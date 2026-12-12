import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { updateSpendCap } from "@/lib/metaApiService";
import { ROLE_LABELS } from "@/lib/permissions";
import { requireAdmin } from "@/lib/apiAuth";
import { createNotification } from "@/lib/notificationModel";
import { emitToUser } from "@/lib/sseManager";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

export async function POST(request) {
  try {
    const auth = await requireAdmin(request);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const { accountId, amount, performedBy, performedByRole, performedByEmail } = await request.json();
    const topUpAmount = Number(amount);

    if (!accountId || !topUpAmount || topUpAmount <= 0) {
      return NextResponse.json({ success: false, message: "accountId and a positive amount are required" }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db(DB_NAME);

    const account = await db.collection("adAccounts").findOne({ _id: new ObjectId(accountId) });
    if (!account) {
      return NextResponse.json({ success: false, message: "Ad account not found" }, { status: 404 });
    }

    // Independent reads once the account is known: fetch concurrently.
    const [metaAccount, ownerDoc] = await Promise.all([
      account.metaAccountId
        ? db.collection("metaAdAccounts").findOne({ metaAccountId: account.metaAccountId })
        : Promise.resolve(null),
      account.uid
        ? db.collection("users").findOne({ uid: account.uid }, { projection: { email: 1 } })
        : Promise.resolve(null),
    ]);
    const localBudgetDollars = Number(account.spendCap || 0);
    const metaBudgetDollars = Number(metaAccount?.spendCap || 0);
    const previousBudgetDollars = metaBudgetDollars > 0 ? metaBudgetDollars : localBudgetDollars;
    const newBudgetDollars = previousBudgetDollars + topUpAmount;

    if (account.metaAccountId) {
      try {
        await updateSpendCap(account.metaAccountId, newBudgetDollars);
      } catch (metaErr) {
        return NextResponse.json({
          success: false,
          message: `Meta spend cap update failed: ${metaErr.message}. Top-up cancelled.`,
        }, { status: 500 });
      }
    }

    const adResult = await db.collection("adAccounts").findOneAndUpdate(
      { _id: new ObjectId(accountId) },
      {
        $set: { spendCap: newBudgetDollars, lastSyncedAt: new Date(), syncSource: "admin_topup", updatedAt: new Date() },
      },
      { returnDocument: "after" }
    );

    if (!adResult) {
      return NextResponse.json({ success: false, message: "Failed to update ad account budget" }, { status: 500 });
    }

    if (account.metaAccountId) {
      await db.collection("metaAdAccounts").findOneAndUpdate(
        { metaAccountId: account.metaAccountId },
        { $set: { spendCap: newBudgetDollars, lastSyncedAt: new Date(), updatedAt: new Date() } }
      ).catch(() => {});
    }

    const performedByName = performedBy || "Admin";
    const performedByRoleLabel = performedByRole ? (ROLE_LABELS[performedByRole] || performedByRole) : "Admin";
    const actorLabel = `${performedByRoleLabel} (${performedByEmail || performedByName})`;

    const accountOwnerEmail = account.email || ownerDoc?.email || "";

    const logDoc = {
      uid: account.uid || "",
      email: accountOwnerEmail,
      type: "ad_account_topup",
      amount: topUpAmount,
      balanceBefore: previousBudgetDollars,
      balanceAfter: newBudgetDollars,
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
        performedBy: performedByName,
        performedByRole,
        performedByEmail,
      },
      createdAt: new Date(),
    };
    await db.collection("balanceLogs").insertOne(logDoc);
    if (account.uid) {
      const notification = await createNotification({
        uid: account.uid,
        role: "customer",
        type: "ad_account_topup",
        title: "Ad account topped up",
        body: `$${topUpAmount.toFixed(2)} was added to "${account.name || account.accountId}".`,
        link: "/user-dashboard/ad-account",
        refType: "ad_account",
        refId: accountId,
        dedupeKey: `ad_account_topup:${accountId}:${logDoc.createdAt.toISOString()}`,
      });
      if (notification) emitToUser(account.uid, "notify", { notification });
    }

    return NextResponse.json({
      success: true,
      message: `Successfully topped up $${topUpAmount.toFixed(2)}. Spend cap updated in Meta.`,
      accountBudget: newBudgetDollars,
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Top-up failed" }, { status: 500 });
  }
}
