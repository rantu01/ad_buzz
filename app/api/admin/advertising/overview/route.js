import { after } from "next/server";
import { requireStaff, authFailure, handleError, readParams, dateInput, ok } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import {
  getAdminOverview,
  getAdminOverviewSummary,
  refreshAdminOverviewInBackground,
  warmAdminOverviewLedger,
  hasDailyOverviewLedger,
} from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_AD_INSIGHTS);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    const input = dateInput(params);
    let data;
    if (params.section === "summary") {
      const snapshot = await getAdminOverviewSummary(input);
      data = snapshot.data;
      if (snapshot.stale) {
        after(async () => {
          try {
            await refreshAdminOverviewInBackground(input);
          } catch (error) {
            console.error("[advertising] Failed to refresh admin overview cache:", error);
          }
        });
      }
    } else {
      data = await getAdminOverview(input);
    }

    // Ensure the daily ledger is warmed in the background after a cold full
    // load or explicit refresh so subsequent filter changes are instant.
    if (input.refresh || !(await hasDailyOverviewLedger())) {
      after(async () => {
        try {
          await warmAdminOverviewLedger({ incrementalOnly: Boolean(input.refresh) });
        } catch (error) {
          console.error("[advertising] Failed to warm overview ledger:", error);
        }
      });
    }

    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
