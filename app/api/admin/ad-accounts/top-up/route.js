import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { updateSpendCap } from "@/lib/metaApiService";
import { ROLE_LABELS, AD_ACCOUNT_TOPUP_PERMISSIONS } from "@/lib/permissions";
import { requireAdmin } from "@/lib/apiAuth";
import { createNotification } from "@/lib/notificationModel";
import { emitToUser } from "@/lib/sseManager";
import { emitMetaAccountEvent } from "@/lib/metaEvents";
import { roundCurrency2 } from "@/lib/accountMath";
import { withTopUpLock, findIdempotentTopUp, resolveLiveSpendCapDollars } from "@/lib/topUpGuard";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

function authFailure(auth) {
  return NextResponse.json({
    success: false,
    message: auth.message,
    errorType: "internal_authorization",
    errorCode: auth.code || "AUTHORIZATION_FAILED",
    errorSource: auth.source || "internal",
    ...(auth.requiredPermissions ? { requiredPermissions: auth.requiredPermissions } : {}),
  }, { status: auth.status });
}

export async function POST(request) {
  try {
    // Top-ups can be initiated from two admin pages. Accept any of the
    // existing permissions that authorize that action instead of relying on
    // an implicit/default permission (which denied every non-admin role).
    const auth = await requireAdmin(
      request,
      AD_ACCOUNT_TOPUP_PERMISSIONS,
      "top up ad accounts"
    );
    if (!auth.ok) return authFailure(auth);
    const body = await request.json();
    const { accountId, amount } = body;
    const topUpAmount = roundCurrency2(amount);
    const idempotencyKey =
      (typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()) ||
      request.headers.get("idempotency-key")?.trim() ||
      request.headers.get("x-idempotency-key")?.trim() ||
      null;

    if (!accountId || !ObjectId.isValid(accountId) || !Number.isFinite(topUpAmount) || topUpAmount <= 0) {
      return NextResponse.json({ success: false, message: "Valid accountId and a positive amount are required" }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db(DB_NAME);

    const existing = await findIdempotentTopUp(db, idempotencyKey, accountId);
    if (existing) {
      return NextResponse.json({
        success: true,
        duplicate: true,
        message: `Top-up already processed. Spend cap is $${Number(existing.balanceAfter || 0).toFixed(2)}.`,
        accountBudget: existing.balanceAfter,
      });
    }

    const account = await db.collection("adAccounts").findOne({ _id: new ObjectId(accountId) });
    if (!account) {
      return NextResponse.json({ success: false, message: "Ad account not found" }, { status: 404 });
    }

    return await withTopUpLock(account.metaAccountId || accountId, async () => {
      const replay = await findIdempotentTopUp(db, idempotencyKey, accountId);
      if (replay) {
        return NextResponse.json({
          success: true,
          duplicate: true,
          message: `Top-up already processed. Spend cap is $${Number(replay.balanceAfter || 0).toFixed(2)}.`,
          accountBudget: replay.balanceAfter,
        });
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

      let previousBudgetDollars = 0;
      let newBudgetDollars = 0;
      try {
        previousBudgetDollars = await resolveLiveSpendCapDollars(account, metaAccount);
        newBudgetDollars = roundCurrency2(previousBudgetDollars + topUpAmount);
        if (account.metaAccountId) {
          await updateSpendCap(account.metaAccountId, newBudgetDollars);
        }
      } catch (metaErr) {
        // Internal authorization already passed. This failure is from Meta,
        // and no local balance/log/spend-cap write has happened yet.
        const metaDetail = String(metaErr.message || "Unknown Meta API error")
          .replace(/^Meta API error:\s*/i, "");
        const metaHint = metaErr.metaPermission
          ? "The configured Meta token does not have the required ads_management access to this ad account. This is a Meta-side permission/access problem, not an internal role permission problem."
          : "Check the configured Meta API token and confirm it can manage this ad account.";
        return NextResponse.json({
          success: false,
          message: `Meta API rejected the spend cap update: ${metaDetail}. Top-up cancelled; no local balance, history or spending records were changed. ${metaHint}`,
          errorType: "meta_api",
          errorCode: metaErr.metaCode != null ? `META_${metaErr.metaCode}` : "META_API_ERROR",
          errorSource: "meta",
          metaCode: metaErr.metaCode ?? null,
          metaSubcode: metaErr.metaSubcode ?? null,
          metaTraceId: metaErr.metaTraceId ?? null,
        }, { status: metaErr.metaCode === "META_BACKOFF" ? 429 : 500 });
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

      // Actor identity comes from the verified Firebase token + database user,
      // never from client-supplied performedBy fields.
      const performedBy = auth.user?.displayName || auth.user?.email || "Admin";
      const performedByRole = auth.role;
      const performedByEmail = auth.user?.email || "";
      const performedByName = performedBy;
      const performedByRoleLabel = ROLE_LABELS[performedByRole] || performedByRole || "Admin";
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
          performedByUid: auth.uid,
          performedByRole,
          performedByEmail,
          ...(idempotencyKey ? { idempotencyKey } : {}),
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
        accountBudget: newBudgetDollars,
      });
    });
  } catch (error) {
    return NextResponse.json({
      success: false,
      message: error.message || "Top-up failed",
      errorType: "server",
      errorCode: error.code || "TOPUP_FAILED",
      errorSource: "server",
    }, { status: error.status || 500 });
  }
}
