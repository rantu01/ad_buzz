import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getAuthenticatedUser, requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS, AD_ACCOUNT_TOPUP_PERMISSIONS, isStaffRole } from "@/lib/permissions";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

const STAFF_HISTORY_PERMISSIONS = [
  ...AD_ACCOUNT_TOPUP_PERMISSIONS,
  PERMISSIONS.VIEW_AD_ACCOUNTS,
  PERMISSIONS.VIEW_TOPUP_RECORDS,
  PERMISSIONS.VIEW_TOPUP_INSIGHTS,
  PERMISSIONS.VIEW_BALANCE_LOGS,
];

function authFailureResponse(auth) {
  return NextResponse.json(
    { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
    { status: auth.status || 401 }
  );
}

export async function GET(request) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth.ok) return authFailureResponse(auth);

    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get("accountId");

    if (!accountId) {
      return NextResponse.json({ success: false, message: "accountId is required" }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db(DB_NAME);

    if (isStaffRole(auth.role)) {
      const staffAuth = await requireAdmin(
        request,
        [
          "ad_account_topup_read",
          "ad_accounts_read",
          "top_up_insights_read",
          "balance_logs_read",
        ],
        "view ad account top-up history"
      );
      if (!staffAuth.ok) return authFailureResponse(staffAuth);
    } else {
      const idClauses = [{ accountId }, { metaAccountId: accountId }];
      if (ObjectId.isValid(accountId)) {
        idClauses.unshift({ _id: new ObjectId(accountId) });
      }
      const ownedAccount = await db.collection("adAccounts").findOne(
        { $or: idClauses, uid: auth.uid },
        { projection: { _id: 1, uid: 1 } }
      );
      if (!ownedAccount) {
        return NextResponse.json({ success: false, message: "Ad account not found" }, { status: 404 });
      }
    }

    const ROLE_LABELS = {
      admin: "Admin",
      technical_manager: "Technical Manager",
      key_manager: "Key Manager",
      accounts_manager: "Accounts Manager",
      support_executive: "Support Executive",
      customer: "Customer",
    };

    const logs = await db
      .collection("balanceLogs")
      .find({
        type: "ad_account_topup",
        "metadata.accountId": accountId,
      })
      .sort({ createdAt: -1 })
      .toArray();

    const history = logs.map((log) => {
      const performedByRole = log.metadata?.performedByRole;
      const performedByEmail = log.metadata?.performedByEmail;
      const performedByName = log.metadata?.performedBy || log.email || "Unknown";
      const performedByRoleLabel = performedByRole ? (ROLE_LABELS[performedByRole] || performedByRole) : "Admin";
      const performedBy = `${performedByRoleLabel} (${performedByEmail || performedByName})`;

      return {
        _id: log._id,
        previousBudget: log.metadata?.previousBudget || 0,
        topUpAmount: log.metadata?.topUpAmount || 0,
        newBudget: log.metadata?.newBudget || 0,
        date: log.createdAt,
        transactionId: log._id.toString(),
        status: "Success",
        performedBy,
        description: log.description || "",
      };
    });

    return NextResponse.json({ success: true, history });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to fetch history" }, { status: 500 });
  }
}
