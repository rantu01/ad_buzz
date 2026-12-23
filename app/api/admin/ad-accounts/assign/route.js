import { NextResponse } from "next/server";
import { assignAdAccount, unassignAdAccount } from "@/lib/adAccountModel";
import { getUserByUid } from "@/lib/userModel";
import { requireAdminSection } from "@/lib/apiAuth";

export async function POST(request) {
  try {
    const auth = await requireAdminSection(request, "ad_accounts", "update", "assign ad accounts");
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
    const auth = await requireAdminSection(request, "ad_accounts", "update", "unassign ad accounts");
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const { searchParams } = new URL(request.url);
    const accountId = searchParams.get("accountId");

    if (!accountId) {
      return NextResponse.json({ success: false, message: "accountId required" }, { status: 400 });
    }

    const result = await unassignAdAccount(accountId);
    return NextResponse.json({ success: true, adAccount: result });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
