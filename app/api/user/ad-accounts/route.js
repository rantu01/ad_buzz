import { NextResponse } from "next/server";
import { getAdAccountsByUid, createAdAccount } from "@/lib/adAccountModel";
import clientPromise from "@/lib/mongodb";
import { META_AD_ACCOUNT_PROJECTION } from "@/lib/projections";
import { startAutoMetaFetch } from "@/lib/autoMetaFetch";
import { computeRemainingBalance, remainingBalanceSource } from "@/lib/accountMath";
import { requireCustomer, requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS, isStaffRole, hasPermission } from "@/lib/permissions";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

function authFailureResponse(auth) {
  return NextResponse.json(
    { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
    { status: auth.status || 401 }
  );
}

startAutoMetaFetch();

function mapMetaStatus(accountStatus) {
  switch (accountStatus) {
    case 1: return "active";
    case 2: return "disabled";
    case 3:
    case 7:
    case 8:
    case 9: return "paused";
    case 100:
    case 101:
    case 202: return "disabled";
    default: return "unknown";
  }
}

function getMetaStatusLabel(accountStatus) {
  switch (accountStatus) {
    case 1: return "Active";
    case 2: return "Disabled";
    case 3: return "Inactive";
    case 7: return "Pending Risk Review";
    case 8: return "Pending Settlement";
    case 9: return "In Grace Period";
    case 100: return "Pending Closure";
    case 101: return "Closed";
    default: return "Unknown";
  }
}

export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailureResponse(auth);

    const { searchParams } = new URL(request.url);
    const requestedUid = searchParams.get("uid");
    let uid = auth.uid;
    if (requestedUid && requestedUid !== auth.uid) {
      const canInspectOther =
        isStaffRole(auth.role) &&
        (auth.role === "admin" ||
          auth.role === "director" ||
          hasPermission(auth.role, PERMISSIONS.VIEW_AD_ACCOUNTS, auth.overrides));
      if (!canInspectOther) {
        return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
      }
      uid = requestedUid;
    }

    const adAccounts = await getAdAccountsByUid(uid);

    const client = await clientPromise;
    const db = client.db(DB_NAME);
    const metaAccounts = await db.collection("metaAdAccounts").find(
      {},
      { projection: META_AD_ACCOUNT_PROJECTION }
    ).toArray();
    const metaByAccountId = {};
    for (const ma of metaAccounts) {
      metaByAccountId[ma.metaAccountId] = ma;
    }

    // Last top-up per account comes from the existing balance-log ledger.
    // Read-only aggregation: no document is created or changed here.
    const lastTopUps = new Map();
    if (adAccounts.length > 0) {
      const accountIds = adAccounts.map((a) => String(a._id));
      const logs = await db.collection("balanceLogs").find({
        uid,
        type: "ad_account_topup",
        "metadata.accountId": { $in: accountIds },
      }).sort({ createdAt: -1 }).toArray();
      for (const log of logs) {
        const key = String(log.metadata?.accountId || "");
        if (key && !lastTopUps.has(key)) {
          lastTopUps.set(key, {
            date: log.createdAt || null,
            amount: Number(log.metadata?.topUpAmount || 0),
            previousBudget: Number(log.metadata?.previousBudget || 0),
            newBudget: Number(log.metadata?.newBudget || 0),
          });
        }
      }
    }

    const enriched = adAccounts.map((acc) => {
      const meta = acc.metaAccountId ? metaByAccountId[acc.metaAccountId] : null;
      if (meta) {
        const remainingBalance = computeRemainingBalance(meta.spendCap, meta.amountSpent);
        return {
          ...acc,
          metaAccountName: meta.name || acc.metaAccountName || acc.name,
          currency: meta.currency || acc.currency || "USD",
          metaStatus: meta.accountStatus,
          metaStatusLabel: getMetaStatusLabel(meta.accountStatus),
          status: mapMetaStatus(meta.accountStatus),
          metaBalance: meta.balance ?? null,
          metaSpendCap: meta.spendCap ?? null,
          metaAmountSpent: meta.amountSpent ?? null,
          remainingBalance,
          remainingBalanceSource: remainingBalanceSource(remainingBalance),
          prepaidBalance: meta.prepaidBalance ?? acc.prepaidBalance ?? null,
          prepaidBalanceStatus: meta.prepaidBalanceStatus || acc.prepaidBalanceStatus || "unavailable",
          isPrepayAccount: meta.isPrepayAccount ?? acc.isPrepayAccount ?? null,
          lastSyncedAt: meta.importedAt || acc.lastSyncedAt || null,
          spent: typeof meta.amountSpent === "number" ? meta.amountSpent : acc.spent,
          lastTopUp: lastTopUps.get(String(acc._id)) || null,
        };
      }
      return {
        ...acc,
        metaStatus: null,
        metaStatusLabel: null,
        metaBalance: null,
        metaSpendCap: null,
        metaAmountSpent: null,
        remainingBalance: null,
        remainingBalanceSource: "unavailable",
        lastTopUp: lastTopUps.get(String(acc._id)) || null,
      };
    });

    const totalBudget = enriched.reduce((s, a) => s + Number(a.metaSpendCap ?? a.spendCap ?? 0), 0);
    const totalSpent = enriched.reduce((s, a) => s + Number(a.metaAmountSpent ?? a.spent ?? 0), 0);
    const activeCount = enriched.filter((a) => a.status === "active").length;

    return NextResponse.json({
      success: true,
      adAccounts: enriched,
      summary: {
        total: enriched.length,
        active: activeCount,
        totalBudget,
        totalSpent,
        remainingBudget: enriched.every((a) => a.remainingBalance != null) ? totalBudget - totalSpent : null,
      },
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to fetch ad accounts" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const auth = await requireAdmin(request, PERMISSIONS.MANAGE_AD_ACCOUNTS, "create user ad accounts");
    if (!auth.ok) return authFailureResponse(auth);

    const body = await request.json();
    const { uid, email, name, accountId, budget, status } = body;

    if (!uid) {
      return NextResponse.json({ success: false, message: "uid required" }, { status: 400 });
    }

    const adAccount = await createAdAccount({ uid, email, name, accountId, budget, status });

    return NextResponse.json({ success: true, adAccount });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to create ad account" }, { status: 500 });
  }
}
