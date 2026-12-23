import { NextResponse } from "next/server";
import { checkManualThrottle } from "@/lib/metaApiService";
import { getMetaAdAccounts, getSyncLogs } from "@/lib/metaSettingsModel";
import { requestPrioritySync, getAutoFetchStatus, scheduleQueuedJobDrain } from "@/lib/autoMetaFetch";
import { enqueueMetaSyncJob, getMetaSyncJobStatus } from "@/lib/metaSyncJobs";
import { getSyncState, getMetaApiTelemetry } from "@/lib/metaSyncState";
import { getClientCount, getChannelSubscriberCount } from "@/lib/sseManager";
import { requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS } from "@/lib/permissions";

const META_SYNC_READ_PERMISSIONS = ["meta_api_read", "ad_accounts_read"];
const META_SYNC_WRITE_PERMISSIONS = ["meta_api_update", "ad_accounts_update"];

// Manual refresh throttle window: collapses rapid clicks (one or many
// clients) into a single Meta sync. Client keeps its own 5-min guard too.
const MANUAL_THROTTLE_MS = 60000;

const READ_META_SYNC_PERMISSIONS = [
  PERMISSIONS.VIEW_META_API,
  PERMISSIONS.MANAGE_META_API,
  PERMISSIONS.VIEW_AD_ACCOUNTS,
  PERMISSIONS.MANAGE_AD_ACCOUNTS,
];

const WRITE_META_SYNC_PERMISSIONS = [
  PERMISSIONS.MANAGE_META_API,
  PERMISSIONS.MANAGE_AD_ACCOUNTS,
];

function authFailureResponse(auth) {
  return NextResponse.json(
    { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
    { status: auth.status || 401 }
  );
}

export async function POST(request) {
  try {
    const auth = await requireAdmin(
      request,
      META_SYNC_READ_PERMISSIONS,
      "access Meta API sync"
    );
    if (!auth.ok) return authFailureResponse(auth);

    const body = await request.json();
    const { action } = body;

    if (action !== "test-connection") {
      const writeAuth = await requireAdmin(request, META_SYNC_WRITE_PERMISSIONS, "run Meta API sync");
      if (!writeAuth.ok) return authFailureResponse(writeAuth);
    }

    if (action === "fetch-accounts") {
      const throttle = await checkManualThrottle("manual:fetch-accounts", MANUAL_THROTTLE_MS);
      if (throttle.throttled) {
        return NextResponse.json({ success: false, message: `Please wait ${throttle.waitSec}s before refreshing again.`, throttled: true }, { status: 429 });
      }
      const job = await enqueueMetaSyncJob({ type: "full_reconcile", source: "manual", priority: 5 });
      // Run the queued job inline when no cron worker is configured. The
      // worker lock + job lease make this safe alongside a real cron worker.
      scheduleQueuedJobDrain();
      const accounts = await getMetaAdAccounts();
      return NextResponse.json({
        success: true,
        accounts,
        count: accounts.length,
        created: 0,
        updated: 0,
        deleted: 0,
        queued: true,
        dispatched: true,
        jobId: job.jobId,
      });
    }

    if (action === "refresh-account") {
      const { metaAccountId } = body;
      if (!metaAccountId) {
        return NextResponse.json({ success: false, message: "metaAccountId required" }, { status: 400 });
      }
      const throttle = await checkManualThrottle(`manual:account:${metaAccountId}`, 30000);
      if (throttle.throttled) {
        return NextResponse.json({ success: false, message: `Please wait ${throttle.waitSec}s before refreshing again.`, throttled: true }, { status: 429 });
      }
      const queued = await requestPrioritySync([metaAccountId], "admin", { forceNow: true, dispatch: true });
      return NextResponse.json({ success: true, ...queued });
    }

    if (action === "sync-spend") {
      const throttle = await checkManualThrottle("manual:sync-spend", MANUAL_THROTTLE_MS);
      if (throttle.throttled) {
        return NextResponse.json({ success: false, message: `Please wait ${throttle.waitSec}s before syncing again.`, throttled: true }, { status: 429 });
      }
      const job = await enqueueMetaSyncJob({ type: "spend_sync", source: "admin", priority: 2 });
      scheduleQueuedJobDrain();
      return NextResponse.json({ success: true, queued: true, dispatched: true, jobId: job.jobId, synced: 0, errors: 0 });
    }

    if (action === "test-connection") {
      const { testConnection } = await import("@/lib/metaApiService");
      const result = await testConnection();
      return NextResponse.json({ success: result.success, message: result.message, connectionTest: result });
    }

    return NextResponse.json({ success: false, message: "Invalid action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function GET(request) {
  try {
    const auth = await requireAdmin(request, META_SYNC_READ_PERMISSIONS, "view Meta API sync status");
    if (!auth.ok) return authFailureResponse(auth);

    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type");

    if (type === "meta-accounts") {
      const accounts = await getMetaAdAccounts();
      return NextResponse.json({ success: true, accounts });
    }

    if (type === "logs") {
      const logs = await getSyncLogs();
      return NextResponse.json({ success: true, logs });
    }

    if (type === "status") {
      // Operational health snapshot. Contains only sync metadata (counts,
      // timestamps, usage %, backoff state) — never tokens or account data.
      const [autoFetch, syncState, telemetry, jobs] = await Promise.all([
        Promise.resolve(getAutoFetchStatus()),
        getSyncState("bm_ad_accounts").catch(() => null),
        getMetaApiTelemetry().catch(() => null),
        getMetaSyncJobStatus().catch(() => []),
      ]);
      return NextResponse.json({
        success: true,
        status: {
          autoFetch,
          lastFullReconcileAt: syncState?.lastFullReconcileAt || null,
          lastSyncedAt: syncState?.lastSyncedAt || null,
          lastAccountCount: syncState?.lastAccountCount ?? null,
          lastUsagePct: syncState?.lastUsagePct ?? null,
          backoffUntil: syncState?.backoffUntil || null,
          lastRateLimitAt: syncState?.lastRateLimitAt || null,
          telemetry,
          jobs,
          sse: {
            connections: getClientCount(),
            adminMetaSubscribers: getChannelSubscriberCount("admin:meta"),
          },
          checkedAt: new Date().toISOString(),
        },
      });
    }

    return NextResponse.json({ success: false, message: "Invalid type parameter" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
