import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { getAllDeposits, updateDepositStatus, getDepositById, getPendingDepositState } from "@/lib/depositModel";
import { creditUserBalance, getUserByUid, getStaffUids } from "@/lib/userModel";
import { createBalanceLog } from "@/lib/balanceLog";
import { getWhatsAppSettings } from "@/lib/whatsappSettingsModel";
import { sendDepositApproved, sendDepositRejected } from "@/lib/whatsappService";
import { ROLE_LABELS } from "@/lib/permissions";
import { createNotificationsForUids, createNotification } from "@/lib/notificationModel";
import { emitToChannel, emitToUser } from "@/lib/sseManager";
import { getSettings } from "@/lib/siteSettingsModel";
import {
  formatUsd,
  formatUsdt,
  getDepositDisplayAmounts,
  getUsdtRateFromSettings,
  isGlobalDeposit,
  usdToUsdt,
} from "@/lib/currency";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "deposits", "read", "view deposits");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const page = searchParams.get("page");
    const limit = searchParams.get("limit");
    const id = searchParams.get("id");
    // Optional list refinements (search / sort / payment method / date
    // range). Absent params keep the legacy query and response shape.
    const search = searchParams.get("search");
    const sort = searchParams.get("sort");
    const paymentMethod = searchParams.get("paymentMethod");
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");

    if (id) {
      const deposit = await getDepositById(id);
      if (!deposit) {
        return NextResponse.json({ success: false, message: "Deposit not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true, deposit });
    }

    // Paged shape when ?page=&limit= are given (admin list);
    // legacy full-list shape otherwise (backward compatible).
    const result = await getAllDeposits(status, { page, limit, search, sort, paymentMethod, dateFrom, dateTo });
    if (result && Array.isArray(result.deposits)) {
      return NextResponse.json({ success: true, ...result });
    }
    return NextResponse.json({ success: true, deposits: result });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to fetch deposits" },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    const auth = await requireAdminSection(request, "deposits", "update", "verify deposits");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const body = await request.json();
    const { depositId, status, approverUid, approverRole, approverEmail, rejectionReason, rejectionFile } = body;

    if (!depositId || !status) {
      return NextResponse.json(
        { success: false, message: "depositId and status required" },
        { status: 400 }
      );
    }

    if (!["approved", "rejected"].includes(status)) {
      return NextResponse.json(
        { success: false, message: "Invalid status" },
        { status: 400 }
      );
    }

    const deposit = await getDepositById(depositId);
    if (!deposit) {
      return NextResponse.json(
        { success: false, message: "Deposit not found" },
        { status: 404 }
      );
    }

    // A deposit may only leave "pending" once. Reject repeat PATCHes
    // (double-click, stale tab, concurrent staff member) BEFORE any balance
    // write happens, so a deposit can never be credited or re-rejected twice.
    if (deposit.status && deposit.status !== "pending") {
      return NextResponse.json(
        {
          success: false,
          message: `This deposit has already been ${deposit.status}.`,
          alreadyProcessed: true,
          status: deposit.status,
        },
        { status: 409 }
      );
    }

    const user = await getUserByUid(deposit.uid);
    if (!user) {
      return NextResponse.json(
        { success: false, message: "Deposit user not found" },
        { status: 404 }
      );
    }

    let updatedUser = user;
    const depositIsGlobal = isGlobalDeposit(deposit);
    let depositDisplay = null;
    if (depositIsGlobal) {
      const settings = await getSettings();
      depositDisplay = getDepositDisplayAmounts(deposit, getUsdtRateFromSettings(settings));
    }

    if (status === "approved") {
      const balanceBefore = Number(user.availableBalance || 0);
      // creditUserBalance already returns the post-update document; reading
      // the user again is a redundant round trip. Write order is unchanged.
      updatedUser = await creditUserBalance(deposit.uid, deposit.amount);

      const approver = approverUid ? await getUserByUid(approverUid) : null;
      const effectiveRole = approverRole || approver?.role;
      const effectiveEmail = approverEmail || approver?.email || "";
      const approverRoleLabel = effectiveRole ? (ROLE_LABELS[effectiveRole] || effectiveRole) : "Unknown";
      const actorLabel = effectiveEmail ? `${approverRoleLabel} (${effectiveEmail})` : approverRoleLabel;

      const logMetadata = {
        approverUid,
        approverRole: effectiveRole,
        approverEmail: effectiveEmail,
      };
      if (depositIsGlobal) {
        logMetadata.currency = "USDT";
        logMetadata.amountUSDT = depositDisplay.amountUSDT;
        logMetadata.amountUSD = deposit.amount;
        logMetadata.usdtRate = depositDisplay.usdtRate;
      }
      await createBalanceLog({
        uid: deposit.uid,
        email: deposit.email || user.email,
        type: "deposit",
        amount: deposit.amount,
        balanceBefore,
        balanceAfter: Number(updatedUser?.availableBalance || 0),
        description: depositIsGlobal
          ? `${actorLabel} approved deposit: ${formatUsdt(depositDisplay.amountUSDT)} (≈ ${formatUsd(depositDisplay.usdAmount)} USD)`
          : `${actorLabel} approved deposit: $${deposit.amount}`,
        referenceId: depositId,
        referenceType: "deposit",
        metadata: logMetadata,
      });
    }

    const result = await updateDepositStatus(depositId, status, approverUid, rejectionReason, rejectionFile);

    // Approval/rejection moves the deposit out of "pending": broadcast so
    // every staff badge/list drops it immediately (best-effort).
    try {
      const state = await getPendingDepositState();
      const amountLabel = depositIsGlobal
        ? `${formatUsdt(depositDisplay.amountUSDT)} (≈ ${formatUsd(depositDisplay.usdAmount)} USD)`
        : `$${Number(deposit.creditedUSD ?? deposit.amount ?? 0).toFixed(2)}`;
      const approved = status === "approved";
      // Persistent logs + live push for the customer (Approved/Failed stage).
      const customerNotif = await createNotification({
        uid: deposit.uid,
        role: "customer",
        type: approved ? "deposit_approved" : "deposit_rejected",
        title: approved
          ? `Deposit ${amountLabel} approved`
          : `Deposit ${amountLabel} failed`,
        body: approved
          ? "Your deposit was approved and your balance has been updated."
          : `Your deposit was rejected${rejectionReason ? `: ${rejectionReason}` : "."}`,
        link: "/user-dashboard/Payment-History",
        refType: "deposit",
        refId: String(result?._id || depositId),
      });
      emitToUser(deposit.uid, "notify", { notification: customerNotif || { title: `Deposit ${status}` } });
      // Same event for the rest of the staff (persistent log + live push).
      const staffUids = await getStaffUids(approverUid ? [approverUid] : []);
      if (staffUids.length > 0) {
        const created = await createNotificationsForUids(staffUids, {
          role: "staff",
          type: approved ? "deposit_approved" : "deposit_rejected",
          title: approved
            ? `Deposit ${amountLabel} approved`
            : `Deposit ${amountLabel} rejected`,
          body: `${deposit.email}'s deposit was ${approved ? "approved" : "rejected"}.`,
          link: "/admin/deposits",
          refType: "deposit",
          refId: String(result?._id || depositId),
        });
        const byId = new Map(created.map((n) => [n.uid, n]));
        for (const staffUid of staffUids) {
          emitToUser(staffUid, "notify", { notification: byId.get(staffUid) || { title: `Deposit ${status}` } });
        }
      }
      const eventDeposit = {
        _id: String(result?._id || depositId),
        email: result?.email || deposit.email,
        amount: result?.amount ?? deposit.amount,
        status,
        createdAt: result?.createdAt || deposit.createdAt,
      };
      if (depositIsGlobal) {
        eventDeposit.customerType = result?.customerType || deposit.customerType;
        eventDeposit.currency = result?.currency || deposit.currency;
        eventDeposit.amountUSDT = result?.amountUSDT ?? deposit.amountUSDT;
        eventDeposit.usdtRate = result?.usdtRate ?? deposit.usdtRate;
        eventDeposit.network = result?.network ?? deposit.network;
      }
      emitToChannel("admin:deposits", "deposit.updated", {
        deposit: eventDeposit,
        pending: state.pending,
      });
    } catch { /* badge reconciles via polling fallback */ }

    const wsSettings = await getWhatsAppSettings();
    if (wsSettings?.enabled && user?.phoneNumber) {
      const name = user.displayName || user.email || "User";
      if (depositIsGlobal) {
        const rate = depositDisplay.usdtRate;
        const amountLabel = `${formatUsdt(depositDisplay.amountUSDT)} (≈ ${formatUsd(depositDisplay.usdAmount)} USD)`;
        const balanceLabel = `${formatUsdt(usdToUsdt(updatedUser?.availableBalance || 0, rate))} (≈ ${formatUsd(updatedUser?.availableBalance || 0)} USD)`;
        if (status === "approved" && wsSettings.notifyOnDeposit !== false) {
          sendDepositApproved(user.phoneNumber, name, deposit.amount, updatedUser?.availableBalance || 0, {
            amountLabel,
            balanceLabel,
          }).catch(() => {});
        } else if (status === "rejected" && wsSettings.notifyOnDeposit !== false) {
          sendDepositRejected(user.phoneNumber, name, deposit.amount, rejectionReason, { amountLabel }).catch(() => {});
        }
      } else if (status === "approved" && wsSettings.notifyOnDeposit !== false) {
        sendDepositApproved(user.phoneNumber, name, deposit.amount, updatedUser?.availableBalance || 0).catch(() => {});
      } else if (status === "rejected" && wsSettings.notifyOnDeposit !== false) {
        sendDepositRejected(user.phoneNumber, name, deposit.amount, rejectionReason).catch(() => {});
      }
    }

    return NextResponse.json({ success: true, deposit: result });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to update deposit" },
      { status: 500 }
    );
  }
}
