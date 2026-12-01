import { requireStaff, authFailure, handleError, readParams, dateInput, ok, fail } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { getCampaignView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_AD_INSIGHTS);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    if (!params.accountId) return fail("An ad account must be selected.", 400);
    const data = await getCampaignView({
      staff: true,
      accountId: params.accountId,
      rangeInput: dateInput(params),
      type: ["campaigns", "adsets", "ads"].includes(params.type) ? params.type : "campaigns",
      status: params.status,
      search: params.search,
      refresh: params.refresh,
    });
    if (data?.ok === false) return fail(data.message, data.status);
    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
