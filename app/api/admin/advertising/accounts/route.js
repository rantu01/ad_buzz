import { requireStaff, authFailure, handleError, readParams, ok } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { getAdminAccounts } from "@/lib/advertising/service";
import { getAssignmentsView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_AD_ACCOUNTS);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    const [accounts, assignments] = await Promise.all([
      getAdminAccounts(),
      getAssignmentsView({ status: "active" }),
    ]);
    const assignedByAccount = new Map();
    for (const a of assignments.assignments || []) {
      const key = String(a.metaAccountId || "").replace(/^act_/, "");
      if (!assignedByAccount.has(key)) assignedByAccount.set(key, []);
      assignedByAccount.get(key).push(a);
    }
    const q = String(params.q || params.search || "").toLowerCase();
    const rows = accounts.map((a) => ({
      ...a,
      assignments: assignedByAccount.get(String(a.metaAccountId || "").replace(/^act_/, "")) || [],
    })).filter((a) => {
      if (params.status && params.status !== "all" && a.statusLabel?.toLowerCase() !== params.status.toLowerCase()) return false;
      if (params.uid && String(a.uid || "") !== String(params.uid)) return false;
      if (q && ![a.name, a.metaAccountId, a.email, a.localName].some((v) => String(v || "").toLowerCase().includes(q))) return false;
      return true;
    });
    return ok({ accounts: rows, total: rows.length });
  } catch (error) {
    return handleError(error);
  }
}
