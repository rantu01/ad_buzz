import { after } from "next/server";
import { requireStaff, authFailure, handleError, readParams, dateInput, ok } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { getAdminOverview, getAdminOverviewSummary } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_AD_INSIGHTS);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    // The summary section serves the cached complete payload for first paint;
    // a stale snapshot is refreshed after the response is sent.
    let data;
    if (params.section === "summary") {
      const snapshot = await getAdminOverviewSummary(dateInput(params));
      data = snapshot.data;
      if (snapshot.stale) {
        after(async () => {
          try {
            await getAdminOverview({ ...dateInput(params), refresh: true });
          } catch (error) {
            console.error("[advertising] Failed to refresh admin overview cache:", error);
          }
        });
      }
    } else {
      data = await getAdminOverview(dateInput(params));
    }
    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
