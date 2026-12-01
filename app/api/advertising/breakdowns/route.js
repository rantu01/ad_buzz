import { requireCustomer, authFailure, handleError, readParams, dateInput, ok, fail } from "@/lib/advertising/http";
import { assertCustomerAccount, getPerformanceView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

// Dedicated breakdown endpoint. The same values are also included in the
// performance payload; this route supports lightweight breakdown-only reads.
export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    const access = await assertCustomerAccount(auth.uid, params.accountId);
    if (!access.ok) return fail(access.message, access.status);
    const data = await getPerformanceView({
      uid: auth.uid,
      accountId: params.accountId,
      rangeInput: dateInput(params),
      refresh: params.refresh,
    });
    if (data?.ok === false) return fail(data.message, data.status);
    return ok({ account: data.account, range: data.range, breakdowns: data.breakdowns, source: data.source });
  } catch (error) {
    return handleError(error);
  }
}
