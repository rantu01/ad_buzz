import { authFailure, handleError, readParams, dateInput, ok, fail } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
import { getCampaignView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_campaigns", "read", "view advertising campaigns");
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    // accountId is optional: the service resolves the first accessible account,
    // so this request can run in parallel with the account selector fetch.
    const data = await getCampaignView({
      staff: true,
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
    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
