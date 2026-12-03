import { requireCustomer, authFailure, handleError, readParams, dateInput, okCached, fail } from "@/lib/advertising/http";
import { getCampaignView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    if (!params.accountId) return fail("An ad account must be selected.", 400);
    const data = await getCampaignView({
      uid: auth.uid,
      accountId: params.accountId,
      rangeInput: dateInput(params),
      type: ["campaigns", "adsets", "ads"].includes(params.type) ? params.type : "campaigns",
      status: params.status,
      search: params.search,
      refresh: params.refresh,
    });
    if (data?.ok === false) return fail(data.message, data.status);
    return okCached(data, request);
  } catch (error) {
    return handleError(error);
  }
}
