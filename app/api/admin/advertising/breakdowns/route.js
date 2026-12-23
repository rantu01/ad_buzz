import { authFailure, handleError, readParams, dateInput, ok, fail } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
import { getPerformanceBreakdowns } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

// Secondary data for the admin performance page. Kept separate from the main
// performance endpoint so KPIs and the trend chart can render first.
export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_performance", "read", "view advertising performance");
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    const data = await getPerformanceBreakdowns({
      staff: true,
      accountId: params.accountId,
      rangeInput: dateInput(params),
      refresh: params.refresh,
    });
    if (data?.ok === false) return fail(data.message, data.status);
    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
