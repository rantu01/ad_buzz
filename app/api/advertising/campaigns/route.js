import { requireCustomer, authFailure, handleError, readParams, dateInput, okCached, fail } from "@/lib/advertising/http";
import { getCampaignView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    // accountId is optional; the service falls back to the first assigned
    // account so the table can load without waiting for the selector.
    const data = await getCampaignView({
      uid: auth.uid,
      accountId: params.accountId,
      rangeInput: dateInput(params),
      type: ["campaigns", "adsets", "ads"].includes(params.type) ? params.type : "campaigns",
      status: params.status,
      search: params.search,
      refresh: params.refresh,
      page: params.page,
      limit: params.limit,
      after: params.after,
    });
    if (data?.ok === false) return fail(data.message, data.status);
    return okCached(data, request);
  } catch (error) {
    return handleError(error);
  }
}
