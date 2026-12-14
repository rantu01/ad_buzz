import { NextResponse } from "next/server";
import { syncAllAdAccounts, checkManualThrottle } from "@/lib/metaApiService";
import { getMetaAdAccounts, getSyncLogs, createSyncLog } from "@/lib/metaSettingsModel";
import { runFullReconcile, requestPrioritySync, getAutoFetchStatus } from "@/lib/autoMetaFetch";
import { getSyncState, getMetaApiTelemetry } from "@/lib/metaSyncState";
import { getClientCount, getChannelSubscriberCount } from "@/lib/sseManager";
import { requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS } from "@/lib/permissions";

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
      [...WRITE_META_SYNC_PERMISSIONS, PERMISSIONS.VIEW_META_API],
      "access Meta API sync"
    );
    if (!auth.ok) return authFailureResponse(auth);

    const body = await request.json();
    const { action } = body;

    if (action !== "test-connection") {
      const writeAuth = await requireAdmin(request, WRITE_META_SYNC_PERMISSIONS, "run Meta API sync");
      if (!writeAuth.ok) return authFailureResponse(writeAuth);
    }

    if (action === "fetch-accounts") {
      const throttle = await checkManualThrottle("manual:fetch-accounts", MANUAL_THROTTLE_MS);
      if (throttle.throttled) {
        return NextResponse.json({ success: false, message: `Please wait ${throttle.waitSec}s before refreshing again.`, throttled: true }, { status: 429 });
      }
      // Single shared incremental reconcile (not one Meta call per client).
      const result = await runFullReconcile("manual");
      if (result?.skipped) {
        return NextResponse.json({ success: false, message: result.message || `Sync skipped (${result.reason}).`, ...result }, { status: result.reason === "locked" ? 429 : 200 });
      }
      const accounts = await getMetaAdAccounts();
      await createSyncLog({ type: "info", message: `Manual fetch: reconciled ${accounts.length} ad accounts from Meta BM` });
      return NextResponse.json({ success: true, accounts, count: accounts.length, created: result.created?.length || 0, updated: result.updated?.length || 0, deleted: result.deleted?.length || 0 });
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
      const queued = requestPrioritySync([metaAccountId]);
      return NextResponse.json({ success: true, ...queued });
    }

    if (action === "sync-spend") {
      const throttle = await checkManualThrottle("manual:sync-spend", MANUAL_THROTTLE_MS);
      if (throttle.throttled) {
        return NextResponse.json({ success: false, message: `Please wait ${throttle.waitSec}s before syncing again.`, throttled: true }, { status: 429 });
      }
      const result = await syncAllAdAccounts();
      if (result.locked) {
        return NextResponse.json({ success: false, message: "Sync already running. Please wait.", locked: true }, { status: 429 });
      }
      return NextResponse.json({ success: true, ...result });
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
    const auth = await requireAdmin(request, READ_META_SYNC_PERMISSIONS, "view Meta API sync status");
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
      const [autoFetch, syncState, telemetry] = await Promise.all([
        Promise.resolve(getAutoFetchStatus()),
        getSyncState("bm_ad_accounts").catch(() => null),
        getMetaApiTelemetry().catch(() => null),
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
