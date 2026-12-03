import { requireCustomer, authFailure, handleError, readParams, dateInput, okCached, fail } from "@/lib/advertising/http";
import { getPerformanceBreakdowns } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

// Breakdown datasets load separately so the main performance view can render sooner.
export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    if (!params.accountId) return fail("An ad account must be selected.", 400);
    const data = await getPerformanceBreakdowns({
      uid: auth.uid,
      accountId: params.accountId,
      rangeInput: dateInput(params),
      refresh: params.refresh,
    });
    if (data?.ok === false) return fail(data.message, data.status);
    return okCached(data, request);
  } catch (error) {
    return handleError(error);
  }
}
