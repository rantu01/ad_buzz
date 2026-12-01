import { requireStaff, authFailure, handleError, readParams, dateInput, ok } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { getAdminOverview } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_AD_INSIGHTS);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    return ok(await getAdminOverview(dateInput(params)));
  } catch (error) {
    return handleError(error);
  }
}
