import { requireStaff, authFailure, handleError, readParams, dateInput, ok, fail } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { getPerformanceView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_AD_INSIGHTS);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    if (!params.accountId) return fail("An ad account must be selected.", 400);
    const data = await getPerformanceView({
      staff: true,
      accountId: params.accountId,
      rangeInput: dateInput(params),
      metric: params.metric,
      groupBy: params.groupBy,
      refresh: params.refresh,
    });
    if (data?.ok === false) return fail(data.message, data.status);
    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
