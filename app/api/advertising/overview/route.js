import { requireCustomer, authFailure, handleError, readParams, dateInput, okCached } from "@/lib/advertising/http";
import {
  getCustomerOverviewSummary,
  hasDailyOverviewLedger,
} from "@/lib/advertising/service";
import { enqueueMetaSyncJob } from "@/lib/metaSyncJobs";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    const input = dateInput(params);
    const snapshot = await getCustomerOverviewSummary(auth.uid, { ...input, refresh: false });
    const data = snapshot.data;
    if (input.refresh || snapshot.stale || Boolean(data?.partial)) {
      try {
        await enqueueMetaSyncJob({
          type: "customer_overview",
          source: "customer-overview",
          uid: auth.uid,
          rangeInput: { range: input.range, from: input.from, to: input.to },
          priority: 3,
        });
      } catch (error) {
        console.error(JSON.stringify({ event: "meta_sync.enqueue_failed", apiSource: "customer-overview", failureReason: error.message }));
      }
    }
    try {
      if (!(await hasDailyOverviewLedger())) {
        await enqueueMetaSyncJob({ type: "overview_ledger", source: "customer-overview", priority: 2 });
      }
    } catch (error) {
      console.error(JSON.stringify({ event: "meta_sync.enqueue_failed", apiSource: "overview-ledger", failureReason: error.message }));
    }

    return okCached(data, request);
  } catch (error) {
    return handleError(error);
  }
}
