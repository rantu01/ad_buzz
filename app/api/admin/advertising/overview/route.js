import { authFailure, handleError, readParams, dateInput, ok } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
import {
  getAdminOverviewSummary,
  hasDailyOverviewLedger,
} from "@/lib/advertising/service";
import { enqueueMetaSyncJob } from "@/lib/metaSyncJobs";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_overview", "read", "view advertising overview");
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    const input = dateInput(params);
    const snapshot = await getAdminOverviewSummary({ ...input, refresh: false });
    const data = snapshot.data;
    const needsRefresh = input.refresh || snapshot.stale || Boolean(data?.partial);
    if (needsRefresh) {
      try {
        await enqueueMetaSyncJob({
          type: "admin_overview",
          source: "admin-overview",
          rangeInput: { range: input.range, from: input.from, to: input.to },
          priority: 4,
        });
      } catch (error) {
        console.error(JSON.stringify({ event: "meta_sync.enqueue_failed", apiSource: "admin-overview", failureReason: error.message }));
      }
    }
    try {
      if (!(await hasDailyOverviewLedger())) {
        await enqueueMetaSyncJob({ type: "overview_ledger", source: "admin-overview", priority: 2 });
      }
    } catch (error) {
      console.error(JSON.stringify({ event: "meta_sync.enqueue_failed", apiSource: "overview-ledger", failureReason: error.message }));
    }

    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
