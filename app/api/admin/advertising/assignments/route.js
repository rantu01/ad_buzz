import { authFailure, handleError, readParams, ok, fail } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
import { getAssignmentsView, getAdminAccounts, invalidateAdvertisingCaches } from "@/lib/advertising/service";
import {
  getActiveAssignment,
  createAdvertisingAssignment,
  deactivateAdvertisingAssignment,
  deleteAdvertisingAssignment,
} from "@/lib/advertising/models";
import { normalizeAccountId } from "@/lib/advertising/constants";
import { findUsersByUids } from "@/lib/advertising/models";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_assignments", "read", "view advertising assignments");
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    return ok(await getAssignmentsView({
      q: params.q,
      status: params.status,
      uid: params.uid || null,
    }));
  } catch (error) {
    return handleError(error);
  }
}

// Assignment is recorded ONLY in the new isolated collection. The existing
// `adAccounts` document (including its uid, budget and financial metadata) is
// never modified by this endpoint.
export async function POST(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_assignments", "create", "create advertising assignments");
    if (!auth.ok) return authFailure(auth);
    const body = await request.json().catch(() => ({}));
    const uid = String(body.uid || "").trim();
    const accountId = normalizeAccountId(body.metaAccountId || body.accountId);
    if (!uid || !accountId) return fail("Customer and ad account are required.", 400);

    const [customer] = await findUsersByUids([uid]);
    if (!customer) return fail("Customer not found.", 404);
    if (customer.role && customer.role !== "customer") return fail("The selected user is not a customer.", 400);

    const accounts = await getAdminAccounts();
    const account = accounts.find((a) => normalizeAccountId(a.metaAccountId) === accountId);
    if (!account) return fail("Ad account not found.", 404);

    const existing = await getActiveAssignment(uid, `act_${accountId}`);
    if (existing) return fail("This account is already assigned to the customer.", 409);

    const assignment = await createAdvertisingAssignment({
      uid,
      metaAccountId: `act_${accountId}`,
      accountName: account.name,
      assignedBy: auth.uid,
      assignedByName: auth.user?.displayName || auth.user?.email || "",
    });
    await invalidateAdvertisingCaches({ uid, accountId: `act_${accountId}` }).catch(() => null);
    return ok({ assignment, message: "Ad account assigned successfully." });
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_assignments", "delete", "delete advertising assignments");
    if (!auth.ok) return authFailure(auth);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return fail("Assignment id is required.", 400);
    const deactivated = await deactivateAdvertisingAssignment(id);
    if (!deactivated) await deleteAdvertisingAssignment(id);
    await invalidateAdvertisingCaches({
      uid: deactivated?.uid || null,
      accountId: deactivated?.metaAccountId || null,
    }).catch(() => null);
    return ok({ message: "Assignment removed. The Meta account and all existing records were left untouched." });
  } catch (error) {
    return handleError(error);
  }
}
