import { NextResponse } from "next/server";
import { authFailure, handleError, readParams, ok } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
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
    const searchParams = request ? new URL(request.url).searchParams : null;
    const isLookup = searchParams?.get("lookup") === "1";

    // lookup=1 allows cross-section access for campaigns/performance pages that need the account selector
    // Allowed for: advertising_accounts_read OR advertising_campaigns_read OR advertising_performance_read
    let auth;
    if (isLookup) {
      auth = await requireAdminSection(request, "advertising_accounts", "read", "view advertising accounts");
      if (!auth.ok) {
        const campaignsAuth = await requireAdminSection(request, "advertising_campaigns", "read", "view advertising campaigns");
        if (!campaignsAuth.ok) {
          const perfAuth = await requireAdminSection(request, "advertising_performance", "read", "view advertising performance");
          if (!perfAuth.ok) {
            return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
          }
          auth = perfAuth;
        } else {
          auth = campaignsAuth;
        }
      }
    } else {
      auth = await requireAdminSection(request, "advertising_accounts", "read", "view advertising accounts");
      if (!auth.ok) return authFailure(auth);
    }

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
