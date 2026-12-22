import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { updateSpendCap } from "@/lib/metaApiService";
import { ROLE_LABELS } from "@/lib/permissions";
import { requireCustomer } from "@/lib/apiAuth";
import { createNotificationsForUids } from "@/lib/notificationModel";
import { getStaffUids, getUserByUid } from "@/lib/userModel";
import { emitToUser } from "@/lib/sseManager";
import { emitMetaAccountEvent } from "@/lib/metaEvents";
import { roundCurrency2 } from "@/lib/accountMath";
import { withTopUpLock, findIdempotentTopUp, resolveLiveSpendCapDollars } from "@/lib/topUpGuard";
import { isWalletFrozen, hasWalletPermission } from "@/lib/walletConstants";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

export async function POST(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const body = await request.json();
    const { accountId, amount } = body;
    const uid = auth.uid;
    const topUpAmount = roundCurrency2(amount);
    const idempotencyKey =
      (typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()) ||
      request.headers.get("idempotency-key")?.trim() ||
      request.headers.get("x-idempotency-key")?.trim() ||
      null;

    if (!uid || !accountId || !ObjectId.isValid(accountId) || !Number.isFinite(topUpAmount) || topUpAmount <= 0) {
      return NextResponse.json({ success: false, message: "uid, valid accountId, and a positive amount are required" }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db(DB_NAME);

    const existing = await findIdempotentTopUp(db, idempotencyKey, accountId);
    if (existing) {
      return NextResponse.json({
        success: true,
        duplicate: true,
        message: `Top-up already processed. Spend cap is $${Number(existing.metadata?.newBudget || 0).toFixed(2)}.`,
        walletBalance: Number(existing.balanceAfter || 0),
        accountBudget: Number(existing.metadata?.newBudget || 0),
      });
    }

    const account = await db.collection("adAccounts").findOne({ _id: new ObjectId(accountId) });
    if (!account) {
      return NextResponse.json({ success: false, message: "Ad account not found" }, { status: 404 });
    }
    if (account.uid !== uid || account.unassignedAt != null) {
      return NextResponse.json({ success: false, message: "This ad account is not assigned to your account." }, { status: 403 });
    }

    return await withTopUpLock(account.metaAccountId || accountId, async () => {
      const replay = await findIdempotentTopUp(db, idempotencyKey, accountId);
      if (replay) {
        return NextResponse.json({
          success: true,
          duplicate: true,
          message: `Top-up already processed. Spend cap is $${Number(replay.metadata?.newBudget || 0).toFixed(2)}.`,
          walletBalance: Number(replay.balanceAfter || 0),
          accountBudget: Number(replay.metadata?.newBudget || 0),
        });
      }

      // Atomically reserve wallet balance before calling Meta so concurrent
      // requests from the same user cannot spend the same funds twice.
      const reserveResult = await db.collection("users").findOneAndUpdate(
        { uid, availableBalance: { $gte: topUpAmount } },
        {
          $inc: { availableBalance: -topUpAmount },
          $set: { updatedAt: new Date() },
        },
        { returnDocument: "before", projection: { password: 0 } }
      );
      const user = reserveResult?.value ?? reserveResult;
      if (!user) {
        const exists = await db.collection("users").findOne({ uid }, { projection: { _id: 1 } });
        if (!exists) {
          return NextResponse.json({ success: false, message: "User not found" }, { status: 404 });
        }
        return NextResponse.json({ success: false, message: "Insufficient wallet balance" }, { status: 400 });
      }

      // Enforce wallet permissions
      if (isWalletFrozen(user)) {
        return NextResponse.json(
          { success: false, message: "Your wallet is frozen. Please contact support.", code: "WALLET_FROZEN" },
          { status: 403 }
        );
      }
      if (!hasWalletPermission(user, "topUp")) {
        return NextResponse.json(
          { success: false, message: "Ad account top-up is currently disabled for your wallet. Please contact support.", code: "TOPUP_DISABLED" },
          { status: 403 }
        );
      }

      const previousWalletBalance = roundCurrency2(Number(user.availableBalance || 0));
      const newBalance = roundCurrency2(previousWalletBalance - topUpAmount);

      const metaAccount = account.metaAccountId
        ? await db.collection("metaAdAccounts").findOne({ metaAccountId: account.metaAccountId })
        : null;

      let previousBudgetDollars = 0;
      let newBudgetDollars = 0;
      try {
        previousBudgetDollars = await resolveLiveSpendCapDollars(account, metaAccount);
        newBudgetDollars = roundCurrency2(previousBudgetDollars + topUpAmount);
        if (account.metaAccountId) {
          await updateSpendCap(account.metaAccountId, newBudgetDollars);
        }
      } catch (metaErr) {
        await db.collection("users").updateOne(
          { uid },
          { $inc: { availableBalance: topUpAmount }, $set: { updatedAt: new Date() } }
        ).catch(() => {});
        return NextResponse.json({
          success: false,
          message: `Meta spend cap update failed: ${metaErr.message}. Top-up cancelled. Ensure your Meta API token has 'ads_management' permission.`,
        }, { status: metaErr.metaCode === "META_BACKOFF" ? 429 : 500 });
      }

      const adResult = await db.collection("adAccounts").findOneAndUpdate(
        { _id: new ObjectId(accountId) },
        {
          $set: { spendCap: newBudgetDollars, lastSyncedAt: new Date(), syncSource: "local_topup", updatedAt: new Date() },
        },
        { returnDocument: "after" }
      );

      const updatedAccount = adResult?.value ?? adResult;
      if (!updatedAccount) {
        await db.collection("users").updateOne(
          { uid },
          { $inc: { availableBalance: topUpAmount }, $set: { updatedAt: new Date() } }
        ).catch(() => {});
        return NextResponse.json({ success: false, message: "Failed to update ad account budget" }, { status: 500 });
      }

      if (account.metaAccountId) {
        await db.collection("metaAdAccounts").findOneAndUpdate(
          { metaAccountId: account.metaAccountId },
          { $set: { spendCap: newBudgetDollars, lastSyncedAt: new Date(), updatedAt: new Date() } }
        ).catch(() => {});
      }

      const performedRoleLabel = user.role ? (ROLE_LABELS[user.role] || user.role) : "Customer";
      const actorLabel = `${performedRoleLabel} (${user.email || uid})`;
      const logDoc = {
        uid,
        email: user.email || "",
        type: "ad_account_topup",
        amount: -topUpAmount,
        balanceBefore: previousWalletBalance,
        balanceAfter: newBalance,
        description: `${actorLabel} topped up $${topUpAmount.toFixed(2)} to ad account "${account.name || account.accountId}"`,
        referenceId: accountId,
        referenceType: "ad_account",
        metadata: {
          accountId,
          accountName: account.name || "",
          previousBudget: previousBudgetDollars,
          newBudget: newBudgetDollars,
          topUpAmount,
          accountIdentifier: account.metaAccountId || account.accountId,
          performedBy: user.displayName || user.email,
          performedByRole: user.role,
          performedByEmail: user.email,
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
        createdAt: new Date(),
      };
      await db.collection("balanceLogs").insertOne(logDoc);
      try {
        const staffUids = await getStaffUids([uid]);
        const staffNotifications = await createNotificationsForUids(staffUids, {
          role: "staff",
          type: "ad_account_topup",
          title: "Customer ad account top-up",
          body: `${user.email || uid} topped up $${topUpAmount.toFixed(2)} on "${account.name || account.accountId}".`,
          link: "/admin/ad-accounts",
          refType: "ad_account",
          refId: accountId,
          dedupeKey: `ad_account_topup:staff:${accountId}:${logDoc.createdAt.toISOString()}`,
        });
        for (const notification of staffNotifications) emitToUser(notification.uid, "notify", { notification });
      } catch (error) {
        console.error("[ad-account-topup] staff notification failed:", error?.message || error);
      }

      if (account.metaAccountId) {
        const syncedAt = new Date().toISOString();
        await emitMetaAccountEvent(
          "ad_account.updated",
          {
            event: "ad_account.updated",
            adAccountId: account.metaAccountId,
            changes: { spendCap: newBudgetDollars },
            account: {
              metaAccountId: account.metaAccountId,
              spendCap: newBudgetDollars,
              ...(typeof metaAccount?.amountSpent === "number" ? { amountSpent: metaAccount.amountSpent } : {}),
            },
            syncedAt,
          },
          account.metaAccountId
        ).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        message: `Successfully topped up $${topUpAmount.toFixed(2)}. Spend cap updated in Meta.`,
        walletBalance: newBalance,
        accountBudget: newBudgetDollars,
      });
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Top-up failed" }, { status: error.status || 500 });
  }
}
