import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { syncAllAdAccounts } from "@/lib/metaApiService";
import { getMetaSettings } from "@/lib/metaSettingsModel";
import { initializeIndexes } from "@/lib/indexes";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

function checkCronAuth(request) {
  const secret = process.env.CRON_SECRET || "";
  if (!secret) {
    return { ok: false, status: 503, message: "CRON_SECRET is not configured on the server" };
  }
  const authHeader = request.headers.get("authorization") || "";
  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const actual = Buffer.from(authHeader, "utf8");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return { ok: false, status: 401, message: "Unauthorized" };
  }
  return { ok: true };
}

initializeIndexes();

export async function POST(request) {
  try {
    const auth = checkCronAuth(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }

    const { type } = await request.json().catch(() => ({ type: "full" }));
    const startTime = Date.now();
    const settings = await getMetaSettings();
    if (!settings?.autoSyncEnabled) {
      return NextResponse.json({ success: false, message: "Auto sync is disabled in settings" });
    }

    const result = await syncAllAdAccounts(undefined, "cron");
    const duration = Date.now() - startTime;
    if (result.locked) {
      return NextResponse.json({ success: false, message: result.message || "Sync already running", locked: true });
    }
    return NextResponse.json({
      success: true,
      type,
      synced: result.synced || 0,
      errors: result.errors || 0,
      duration,
      message: result.message || `Synced ${result.synced || 0} accounts in ${duration}ms`,
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function GET(request) {
  try {
    const auth = checkCronAuth(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }

    const client = await clientPromise;
    const db = client.db(DB_NAME);
    const settings = await getMetaSettings();
    const lastSyncLog = await db.collection("syncLogs").find({}).sort({ createdAt: -1 }).limit(1).toArray();
    const lock = await db.collection("syncLocks").findOne({ name: "meta_sync", locked: true });

    return NextResponse.json({
      success: true,
      autoSyncEnabled: settings?.autoSyncEnabled || false,
      lastSync: lastSyncLog[0] || null,
      lockHeld: lock?.locked || false,
      lockExpiresAt: lock?.expiresAt || null,
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
