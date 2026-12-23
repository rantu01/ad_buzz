import { authFailure, handleError, readParams, dateInput, ok, fail } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
import { getPerformanceView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_performance", "read", "view advertising performance");
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    // Breakdowns can be deferred to /api/admin/advertising/breakdowns so the
    // metrics and trend chart do not wait for four extra Meta queries.
    const data = await getPerformanceView({
      staff: true,
      accountId: params.accountId,
      rangeInput: dateInput(params),
      metric: params.metric,
      groupBy: params.groupBy,
      refresh: params.refresh,
      breakdown: params.breakdown,
    });
    if (data?.ok === false) return fail(data.message, data.status);
    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
