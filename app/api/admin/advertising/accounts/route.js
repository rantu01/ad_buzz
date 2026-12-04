import { requireStaff, authFailure, handleError, readParams, ok } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { getAdminAccounts } from "@/lib/advertising/service";
import { getAssignmentsView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

// Fields the two admin advertising pages actually render in the account
// selector / customer filter. The old response spread the entire enriched
// account object plus raw assignment documents (~285 KB for 518 accounts).
const SELECTOR_FIELDS = [
  "id", "metaAccountId", "name", "status", "statusLabel", "accountStatus",
  "health", "currency", "prepaidBalance", "prepaidBalanceStatus",
  "assignmentSource", "syncStatus", "uid", "email",
];

function project(account) {
  const row = {};
  for (const key of SELECTOR_FIELDS) {
    if (account[key] !== undefined) row[key] = account[key];
  }
  return row;
}

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_AD_ACCOUNTS);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    const includeAssignments = new URL(request.url).searchParams.get("includeAssignments") === "1";

    // Assignment docs are only needed by the assignments page, which uses its
    // own endpoint. Skip that work entirely for the selector consumers.
    const [accounts, assignments] = await Promise.all([
      getAdminAccounts(),
      includeAssignments ? getAssignmentsView({ status: "active" }) : Promise.resolve(null),
    ]);
    const assignedByAccount = new Map();
    for (const a of assignments?.assignments || []) {
      const key = String(a.metaAccountId || "").replace(/^act_/, "");
      if (!assignedByAccount.has(key)) assignedByAccount.set(key, []);
      assignedByAccount.get(key).push(a);
    }

    const q = String(params.q || params.search || "").toLowerCase();
    const filtered = accounts.filter((a) => {
      if (params.status && params.status !== "all" && a.statusLabel?.toLowerCase() !== params.status.toLowerCase()) return false;
      if (params.uid && String(a.uid || "") !== String(params.uid)) return false;
      if (q && ![a.name, a.metaAccountId, a.email, a.localName].some((v) => String(v || "").toLowerCase().includes(q))) return false;
      return true;
    });

    // Server-side pagination is available and clamped; callers that need the
    // full selector list (the campaigns/performance pages) request a page size
    // large enough to cover it, but still receive a compact, projected shape.
    const hasPaging = new URL(request.url).searchParams.has("page") || new URL(request.url).searchParams.has("limit");
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(Math.max(Number(params.limit) || 200, 1), 500);
    const total = filtered.length;
    const rows = (hasPaging ? filtered.slice((page - 1) * limit, page * limit) : filtered)
      .map((a) => {
        const row = project(a);
        if (includeAssignments) row.assignments = assignedByAccount.get(String(a.metaAccountId || "").replace(/^act_/, "")) || [];
        return row;
      });

    return ok(hasPaging
      ? { accounts: rows, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) }
      : { accounts: rows, total });
  } catch (error) {
    return handleError(error);
  }
}
