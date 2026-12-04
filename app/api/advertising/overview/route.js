import { after } from "next/server";
import { requireCustomer, authFailure, handleError, readParams, dateInput, okCached } from "@/lib/advertising/http";
import {
  getCustomerOverview,
  getCustomerOverviewSummary,
  refreshCustomerOverviewInBackground,
  warmAdminOverviewLedger,
  hasDailyOverviewLedger,
} from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    const input = dateInput(params);
    let data;
    if (params.section === "summary") {
      const snapshot = await getCustomerOverviewSummary(auth.uid, input);
      data = snapshot.data;
      if (snapshot.stale) {
        after(async () => {
          try {
            await refreshCustomerOverviewInBackground(auth.uid, input);
          } catch (error) {
            console.error("[advertising] Failed to refresh customer overview cache:", error);
          }
        });
      }
    } else {
      data = await getCustomerOverview(auth.uid, input);
    }

    if (!(await hasDailyOverviewLedger())) {
      after(async () => {
        try {
          await warmAdminOverviewLedger();
        } catch (error) {
          console.error("[advertising] Failed to warm overview ledger:", error);
        }
      });
    }

    return okCached(data, request);
  } catch (error) {
    return handleError(error);
  }
}
