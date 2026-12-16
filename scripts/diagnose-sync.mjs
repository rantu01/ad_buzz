import { MongoClient } from "mongodb";
import { readFileSync } from "fs";

// Load .env without printing secrets.
try {
  const envText = readFileSync(new URL("../.env", import.meta.url), "utf8");
  for (const line of envText.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) {
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      process.env[m[1]] = v;
    }
  }
} catch { /* .env missing is fine when env vars are exported */ }

const MONGODB_URI = process.env.MONGODB_URI || "";
const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";
if (!MONGODB_URI) {
  console.error("MONGODB_URI is not configured");
  process.exit(1);
}

const client = new MongoClient(MONGODB_URI);

async function main() {
  await client.connect();
  const db = client.db(DB_NAME);

  console.log("============================================");
  console.log("META REAL-TIME SYNC DIAGNOSTIC REPORT");
  console.log("============================================\n");

  // 1. META SETTINGS
  console.log("--- 1. META SETTINGS (metaSettings) ---");
  const metaSettings = await db.collection("metaSettings").findOne({ _id: "global" });
  if (metaSettings) {
    console.log("  businessManagerId:", metaSettings.businessManagerId || "NOT SET");
    console.log("  appId:", metaSettings.appId || "NOT SET");
    console.log("  hasAccessToken:", !!metaSettings.accessToken);
    console.log("  hasAppSecret:", !!metaSettings.appSecret);
    console.log("  autoSyncEnabled:", metaSettings.autoSyncEnabled);
    console.log("  updatedAt:", metaSettings.updatedAt);
  } else {
    console.log("  NO META SETTINGS CONFIGURED");
  }

  // 2. SYNC STATE (metaSyncState)
  console.log("\n--- 2. SYNC STATE (metaSyncState) ---");
  const syncState = await db.collection("metaSyncState").findOne({ _id: "bm_ad_accounts" });
  if (syncState) {
    console.log("  lastFullReconcileAt:", syncState.lastFullReconcileAt);
    console.log("  lastSyncedAt:", syncState.lastSyncedAt);
    console.log("  lastAccountCount:", syncState.lastAccountCount);
    console.log("  lastUsagePct:", syncState.lastUsagePct);
    console.log("  backoffUntil:", syncState.backoffUntil);
    console.log("  lastRateLimitAt:", syncState.lastRateLimitAt);
    console.log("  updatedAt:", syncState.updatedAt);
  } else {
    console.log("  NO SYNC STATE RECORD");
  }

  // 3. TELEMETRY (metaSyncState)
  console.log("\n--- 3. META API TELEMETRY (metaSyncState.meta_telemetry) ---");
  const telemetry = await db.collection("metaSyncState").findOne({ _id: "meta_telemetry" });
  if (telemetry) {
    console.log("  totalCalls:", telemetry.totalCalls);
    console.log("  errorCalls:", telemetry.errorCalls);
    console.log("  rateLimitCalls:", telemetry.rateLimitCalls);
    console.log("  lastEndpoint:", telemetry.lastEndpoint);
    console.log("  lastCallAt:", telemetry.lastCallAt);
    console.log("  updatedAt:", telemetry.updatedAt);
    if (telemetry.accounts) {
      console.log("  Per-account telemetry:");
      for (const [acctId, stats] of Object.entries(telemetry.accounts)) {
        console.log(`    ${acctId}: calls=${stats.calls}, errors=${stats.errors}, rateLimits=${stats.rateLimits}, lastEndpoint=${stats.lastEndpoint}, lastCallAt=${stats.lastCallAt}`);
      }
    }
  } else {
    console.log("  NO TELEMETRY RECORD");
  }

  // 4. SYNC LOCKS
  console.log("\n--- 4. SYNC LOCKS (syncLocks) ---");
  const locks = await db.collection("syncLocks").find({}).toArray();
  for (const lock of locks) {
    console.log(`  ${lock.name}: locked=${lock.locked}, ownerToken=${lock.ownerToken}, lockedAt=${lock.lockedAt}, expiresAt=${lock.expiresAt}, throttledUntil=${lock.throttledUntil}`);
  }

  // 5. SYNC JOBS QUEUE (metaSyncJobs)
  console.log("\n--- 5. SYNC JOBS QUEUE (metaSyncJobs) ---");
  const jobs = await db.collection("metaSyncJobs").find({}).sort({ createdAt: -1 }).limit(20).toArray();
  console.log(`  Total jobs: ${jobs.length}`);
  for (const job of jobs) {
    console.log(`  ${job._id}: type=${job.type}, status=${job.status}, source=${job.source}, metaAccountId=${job.metaAccountId}, attempts=${job.attempts}, availableAt=${job.availableAt}, startedAt=${job.startedAt}, leaseExpiresAt=${job.leaseExpiresAt}, lastError=${job.lastError}, rerunRequested=${job.rerunRequested}, createdAt=${job.createdAt}, updatedAt=${job.updatedAt}`);
  }

  // 6. PENDING JOBS DETAIL
  console.log("\n--- 6. PENDING/RUNNING JOBS DETAIL ---");
  const pendingJobs = await db.collection("metaSyncJobs").find({ status: { $in: ["pending", "running"] } }).toArray();
  console.log(`  Pending/Running jobs: ${pendingJobs.length}`);
  const now = new Date();
  for (const job of pendingJobs) {
    const availMs = job.availableAt ? new Date(job.availableAt).getTime() - now.getTime() : 0;
    const leaseMs = job.leaseExpiresAt ? new Date(job.leaseExpiresAt).getTime() - now.getTime() : 0;
    console.log(`  ${job._id}: availableIn=${availMs > 0 ? `${Math.round(availMs/1000)}s` : "NOW"}, leaseExpiresIn=${leaseMs > 0 ? `${Math.round(leaseMs/1000)}s` : "EXPIRED"}`);
  }

  // 7. WEBHOOK EVENTS
  console.log("\n--- 7. WEBHOOK EVENTS (webhookEvents) ---");
  const webhookEvents = await db.collection("webhookEvents").find({}).sort({ receivedAt: -1 }).limit(20).toArray();
  console.log(`  Recent webhook events: ${webhookEvents.length}`);
  for (const evt of webhookEvents) {
    console.log(`  ${evt._id}: receivedAt=${evt.receivedAt}, expiresAt=${evt.expiresAt}`);
  }

  // 8. META AD ACCOUNTS (metaAdAccounts)
  console.log("\n--- 8. META AD ACCOUNTS (metaAdAccounts) ---");
  const metaAccounts = await db.collection("metaAdAccounts").find({}).sort({ importedAt: -1 }).limit(10).toArray();
  console.log(`  Total metaAdAccounts: ${await db.collection("metaAdAccounts").countDocuments()}`);
  console.log("  Recent 10 (by importedAt):");
  for (const acc of metaAccounts) {
    console.log(`  ${acc.metaAccountId}: name="${acc.name}", importedAt=${acc.importedAt}, accountStatus=${acc.accountStatus}, spendCap=${acc.spendCap}, amountSpent=${acc.amountSpent}, fingerprint=${acc.fingerprint?.slice(0,8)}`);
  }

  // 9. AD ACCOUNTS (adAccounts) - UI source of truth
  console.log("\n--- 9. AD ACCOUNTS (adAccounts) ---");
  const adAccounts = await db.collection("adAccounts").find({ unassignedAt: null }).sort({ lastSyncedAt: -1 }).limit(10).toArray();
  console.log(`  Total assigned adAccounts: ${await db.collection("adAccounts").countDocuments({ unassignedAt: null })}`);
  console.log("  Recent 10 (by lastSyncedAt):");
  for (const acc of adAccounts) {
    console.log(`  ${acc._id}: metaAccountId=${acc.metaAccountId}, name="${acc.name}", lastSyncedAt=${acc.lastSyncedAt}, lastAttemptedSyncAt=${acc.lastAttemptedSyncAt}, syncStatus=${acc.syncStatus}, syncError=${acc.syncError}, metaSpendCap=${acc.metaSpendCap}, metaAmountSpent=${acc.metaAmountSpent}, metaStatus=${acc.metaStatus}`);
  }

  // 10. SYNC LOGS
  console.log("\n--- 10. SYNC LOGS (syncLogs) ---");
  const syncLogs = await db.collection("syncLogs").find({}).sort({ createdAt: -1 }).limit(10).toArray();
  console.log(`  Recent sync logs: ${syncLogs.length}`);
  for (const log of syncLogs) {
    console.log(`  ${log.createdAt}: type=${log.type}, message=${log.message?.slice(0,120)}, duration=${log.duration}ms`);
    if (log.details?.failureReason) console.log(`    failureReason: ${log.details.failureReason}`);
    if (log.details?.retryAfterMs) console.log(`    retryAfterMs: ${log.details.retryAfterMs}`);
  }

  // 11. TIMESTAMP COMPARISON
  console.log("\n--- 11. TIMESTAMP COMPARISON ---");
  const nowMs = Date.now();
  const metaLatest = metaAccounts[0]?.importedAt ? new Date(metaAccounts[0].importedAt).getTime() : 0;
  const adLatest = adAccounts[0]?.lastSyncedAt ? new Date(adAccounts[0].lastSyncedAt).getTime() : 0;
  const syncStateSynced = syncState?.lastSyncedAt ? new Date(syncState.lastSyncedAt).getTime() : 0;
  const syncStateReconcile = syncState?.lastFullReconcileAt ? new Date(syncState.lastFullReconcileAt).getTime() : 0;
  const lastLog = syncLogs[0]?.createdAt ? new Date(syncLogs[0].createdAt).getTime() : 0;

  console.log(`  Now: ${new Date().toISOString()}`);
  console.log(`  metaAdAccounts.latest.importedAt: ${metaLatest ? new Date(metaLatest).toISOString() : "N/A"} (${metaLatest ? Math.round((nowMs - metaLatest)/60000) : "N/A"} min ago)`);
  console.log(`  adAccounts.latest.lastSyncedAt: ${adLatest ? new Date(adLatest).toISOString() : "N/A"} (${adLatest ? Math.round((nowMs - adLatest)/60000) : "N/A"} min ago)`);
  console.log(`  metaSyncState.lastSyncedAt: ${syncStateSynced ? new Date(syncStateSynced).toISOString() : "N/A"} (${syncStateSynced ? Math.round((nowMs - syncStateSynced)/60000) : "N/A"} min ago)`);
  console.log(`  metaSyncState.lastFullReconcileAt: ${syncStateReconcile ? new Date(syncStateReconcile).toISOString() : "N/A"} (${syncStateReconcile ? Math.round((nowMs - syncStateReconcile)/60000) : "N/A"} min ago)`);
  console.log(`  syncLogs.latest.createdAt: ${lastLog ? new Date(lastLog).toISOString() : "N/A"} (${lastLog ? Math.round((nowMs - lastLog)/60000) : "N/A"} min ago)`);

  // 12. BACKOFF CHECK
  console.log("\n--- 12. BACKOFF STATUS ---");
  if (syncState?.backoffUntil) {
    const backoffMs = new Date(syncState.backoffUntil).getTime() - nowMs;
    console.log(`  GLOBAL BACKOFF ACTIVE: ${backoffMs > 0 ? `Expires in ${Math.round(backoffMs/1000)}s` : "EXPIRED (should be cleared)"}`);
  } else {
    console.log("  No global backoff");
  }

  // 13. WORKER LOCK CHECK
  console.log("\n--- 13. WORKER LOCK STATUS ---");
  const workerLock = await db.collection("syncLocks").findOne({ name: "meta_sync_job_worker" });
  if (workerLock) {
    const leaseMs = workerLock.expiresAt ? new Date(workerLock.expiresAt).getTime() - nowMs : 0;
    console.log(`  meta_sync_job_worker: locked=${workerLock.locked}, expiresIn=${leaseMs > 0 ? `${Math.round(leaseMs/1000)}s` : "EXPIRED"}`);
  } else {
    console.log("  No worker lock record");
  }

  // 14. PER-ACCOUNT DRILL DOWN (sample 3 accounts)
  console.log("\n--- 14. PER-ACCOUNT DRILL DOWN (first 3 metaAdAccounts) ---");
  const sampleAccounts = metaAccounts.slice(0, 3);
  for (const metaAcc of sampleAccounts) {
    const adAcc = await db.collection("adAccounts").findOne({ metaAccountId: metaAcc.metaAccountId });
    console.log(`\n  Meta Account: ${metaAcc.metaAccountId} (${metaAcc.name})`);
    console.log(`    metaAdAccounts: importedAt=${metaAcc.importedAt}, accountStatus=${metaAcc.accountStatus}, spendCap=${metaAcc.spendCap}, amountSpent=${metaAcc.amountSpent}, fingerprint=${metaAcc.fingerprint?.slice(0,8)}`);
    if (adAcc) {
      console.log(`    adAccounts: lastSyncedAt=${adAcc.lastSyncedAt}, lastAttemptedSyncAt=${adAcc.lastAttemptedSyncAt}, syncStatus=${adAcc.syncStatus}, syncError=${adAcc.syncError}, metaSpendCap=${adAcc.metaSpendCap}, metaAmountSpent=${adAcc.metaAmountSpent}, metaStatus=${adAcc.metaStatus}`);
    } else {
      console.log(`    adAccounts: NOT FOUND`);
    }
  }

  // 15. CRON SECRET CHECK
  console.log("\n--- 15. ENVIRONMENT CHECK ---");
  console.log(`  CRON_SECRET: ${process.env.CRON_SECRET ? "SET" : "NOT SET (required for cron)"}`);
  console.log(`  META_WEBHOOK_VERIFY_TOKEN: ${process.env.META_WEBHOOK_VERIFY_TOKEN ? "SET" : "NOT SET (required for webhook)"}`);
  console.log(`  META_APP_SECRET: ${process.env.META_APP_SECRET ? "SET" : "NOT SET (optional, can be in metaSettings)"}`);
  console.log(`  META_FETCH_TIMEOUT_MS: ${process.env.META_FETCH_TIMEOUT_MS || "default (30000)"}`);
  console.log(`  META_FETCH_RETRIES: ${process.env.META_FETCH_RETRIES || "default (2)"}`);
  console.log(`  META_SYNC_MAX_PAGES: ${process.env.META_SYNC_MAX_PAGES || "default (100)"}`);

  await client.close();
  console.log("\n============================================");
  console.log("DIAGNOSTIC COMPLETE");
  console.log("============================================");
}

main().catch(console.error);