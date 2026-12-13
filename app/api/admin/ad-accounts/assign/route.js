import { NextResponse } from "next/server";
import { assignAdAccount, unassignAdAccount } from "@/lib/adAccountModel";
import { getUserByUid } from "@/lib/userModel";
import { requireAdmin } from "@/lib/apiAuth";
import { createNotification } from "@/lib/notificationModel";
import { emitToUser } from "@/lib/sseManager";
import { PERMISSIONS } from "@/lib/permissions";

export async function POST(request) {
  try {
    const auth = await requireAdmin(request, PERMISSIONS.MANAGE_AD_ACCOUNTS);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const body = await request.json();
    const { accountIds, uid } = body;
    const assignedBy = auth.user?.displayName || auth.user?.email || auth.uid;

    if (!accountIds || !uid || !assignedBy) {
      return NextResponse.json({ success: false, message: "accountIds, uid, and assignedBy are required" }, { status: 400 });
    }

    const user = await getUserByUid(uid);
    if (!user) {
      return NextResponse.json({ success: false, message: "User not found with this UID" }, { status: 404 });
    }

    const ids = Array.isArray(accountIds) ? accountIds : [accountIds];
    if (ids.length === 0) {
      return NextResponse.json({ success: false, message: "At least one accountId is required" }, { status: 400 });
    }

    // Independent per-account writes: run concurrently instead of serially
    // (was: 2 sequential DB ops × N accounts). Same results/errors shape.
    const settled = await Promise.all(ids.map(async (accountId) => {
      try {
        const result = await assignAdAccount(accountId, uid, user.email || "", assignedBy);
        if (!result) throw new Error("Ad account not found");
        return { ok: true, result };
      } catch (err) {
        return { ok: false, accountId, message: err.message };
      }
    }));

    const results = settled.filter((s) => s.ok).map((s) => s.result);
    const errors = settled.filter((s) => !s.ok).map((s) => ({ accountId: s.accountId, message: s.message }));
    for (const account of results) {
      // The assignment itself already succeeded; a notification failure must
      // not turn a successful write into an "Assign failed" response.
      try {
        const notification = await createNotification({
          uid,
          role: "customer",
          type: "ad_account_assigned",
          title: "Ad account assigned",
          body: `Ad account "${account.name || account.accountId || account._id}" was assigned to you.`,
          link: "/user-dashboard/ad-account",
          refType: "ad_account",
          refId: String(account._id),
          dedupeKey: `ad_account_assigned:${String(account._id)}:${uid}`,
        });
        if (notification) emitToUser(uid, "notify", { notification });
      } catch (notificationError) {
        console.error(`[admin/ad-accounts/assign] Notification failed for account ${account._id}:`, notificationError.message);
      }
    }

    if (results.length === 0) {
      return NextResponse.json({
        success: false,
        message: errors.length === 1 ? errors[0].message : `Failed to assign ${errors.length} account(s)`,
        assigned: 0,
        errors: errors.length,
        adAccounts: [],
        errorDetails: errors,
      }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      assigned: results.length,
      errors: errors.length,
      adAccounts: results,
      errorDetails: errors.length > 0 ? errors : undefined,
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const auth = await requireAdmin(request, PERMISSIONS.MANAGE_AD_ACCOUNTS);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get("accountId");

    if (!accountId) {
      return NextResponse.json({ success: false, message: "accountId required" }, { status: 400 });
    }

    const result = await unassignAdAccount(accountId);
    if (result?.uid) {
      const notification = await createNotification({
        uid: result.uid,
        role: "customer",
        type: "ad_account_unassigned",
        title: "Ad account unassigned",
        body: `Ad account "${result.name || result.accountId || accountId}" was removed from your account.`,
        link: "/user-dashboard/ad-account",
        refType: "ad_account",
        refId: accountId,
        dedupeKey: `ad_account_unassigned:${accountId}:${result.uid}`,
      });
      if (notification) emitToUser(result.uid, "notify", { notification });
    }
    return NextResponse.json({ success: true, adAccount: result });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
