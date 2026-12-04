import { requireStaff, authFailure, handleError, readParams, dateInput, ok } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { getAdminOverview, getAdminOverviewSummary } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_AD_INSIGHTS);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    // section=summary is the first-paint read (local MongoDB only). The
    // default still returns the complete, unchanged overview payload.
    const data = params.section === "summary"
      ? await getAdminOverviewSummary(dateInput(params))
      : await getAdminOverview(dateInput(params));
    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
