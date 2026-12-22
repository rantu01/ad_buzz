import { randomUUID } from "node:crypto";
import { fetchAdAccountsFromBM, fetchSingleAdAccountFromMeta, acquireSyncLock, extendSyncLock, releaseSyncLock, syncAllAdAccounts } from "./metaApiService";
import { createSyncLog, getMetaSettings } from "./metaSettingsModel";
import { ensureAdAccountsForMeta } from "./adAccountModel";
import { emitToAll } from "./sseManager";
import { emitMetaAccountEvent, emitMetaAccountEvents } from "./metaEvents";
import { fingerprintMetaAccount, diffMetaAccount, getSyncState, setSyncState, getBackoffRemainingMs, isRateLimitError } from "./metaSyncState";
import clientPromise from "./mongodb";
import { enqueueMetaSyncJob, claimNextMetaSyncJob, claimNextMetaAccountJob, renewMetaSyncJobLease, completeMetaSyncJob, failMetaSyncJob } from "./metaSyncJobs";
import { executeTargetedAccountSync, drainTargetedQueue } from "./targetedAccountSync";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";
const AUTO_SYNC_LOCK_NAME = "auto_meta_sync";
const MIN_AUTO_RECONCILE_GAP_MS = 4 * 60 * 1000;
let lastRunState = { state: "idle", accountCount: 0, updatedCount: 0, createdCount: 0, deletedCount: 0, lastRunAt: null, lastError: null };

// Never clobber a known-good prepaid Funds value with an unreadable sync.
// When Meta omits funding_source_details (bulk edge gaps, permission
// fallback), incoming prepaid is null — keep the stored number instead of
// wiping real funds back to N/A. Mutates `setObj` in place.
function preserveKnownPrepaid(oldDoc, setObj) {
  if (
    setObj &&
    setObj.prepaidBalance == null &&
    oldDoc &&
    typeof oldDoc.prepaidBalance === "number"
  ) {
    delete setObj.prepaidBalance;
    delete setObj.prepaidBalanceStatus;
  }
  return setObj;
}

function mapMetaStatusToLocal(accountStatus) {
  switch (accountStatus) {
    case 1: return "active";
    case 2: return "disabled";
    case 3:
    case 7:
    case 8:
    case 9: return "paused";
    case 100:
    case 101:
    case 202: return "disabled";
    default: return "unknown";
  }
}

// Denormalized Meta snapshot fields. Always safe to refresh: values are only
// written when Meta actually returned them, so a partial/failed response can
// never overwrite a valid stored value with undefined/null.
function buildMetaSnapshotFields(meta) {
  const patch = {};
  if (meta.spendCap !== undefined && meta.spendCap !== null) patch.metaSpendCap = meta.spendCap;
  if (meta.amountSpent !== undefined && meta.amountSpent !== null) patch.metaAmountSpent = meta.amountSpent;
  if (meta.accountStatus !== undefined && meta.accountStatus !== null) {
    patch.metaStatus = meta.accountStatus;
    patch.metaStatusLabel = meta.accountStatus === 1 ? "Active" : meta.accountStatus === 2 ? "Disabled" : meta.accountStatus === 3 ? "Inactive" : null;
  }
  if (meta.fundingSourceDetails !== undefined && meta.fundingSourceDetails !== null) patch.fundingSourceDetails = meta.fundingSourceDetails;
  return patch;
}

function buildAdAccountPatch(meta, changes) {
  const patch = {
    lastSyncedAt: new Date(),
    syncStatus: "synced",
    syncError: null,
    ...buildMetaSnapshotFields(meta),
  };
  // Propagate every dashboard-visible Meta field into adAccounts.
  // This is the rename fix: name/metaAccountName/currency/status must
  // follow Meta, never stay frozen at import-time values.
  if ("name" in changes) {
    patch.name = meta.name;
    patch.metaAccountName = meta.name;
  }
  if ("currency" in changes) patch.currency = meta.currency;
  if ("accountStatus" in changes || "disableReason" in changes) {
    patch.status = mapMetaStatusToLocal(meta.accountStatus);
  }
  if ("spendCap" in changes) patch.spendCap = meta.spendCap;
  if ("amountSpent" in changes) patch.spent = meta.amountSpent;
  if ("prepaidBalance" in changes) {
    patch.prepaidBalance = meta.prepaidBalance ?? null;
    patch.prepaidBalanceStatus = meta.prepaidBalanceStatus || "unavailable";
  }
  if ("isPrepayAccount" in changes) patch.isPrepayAccount = meta.isPrepayAccount ?? null;
  return patch;
}

async function applyIncrementalDiff(metaAccounts, metrics) {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  const now = new Date();

  let startedAt = Date.now();
  const incomingById = new Map(metaAccounts.map((m) => [m.metaAccountId, m]));
  const existingMeta = await db.collection("metaAdAccounts")
    .find({})
    .project({
      metaAccountId: 1,
      name: 1,
      accountStatus: 1,
      currency: 1,
      balance: 1,
      spendCap: 1,
      amountSpent: 1,
      disableReason: 1,
      prepaidBalance: 1,
      isPrepayAccount: 1,
    })
    .toArray();
  metrics.databaseReadMs += Date.now() - startedAt;
  const existingById = new Map(existingMeta.map((m) => [m.metaAccountId, m]));

  const created = [];
  const updated = []; // { metaAccountId, changes, fingerprint }
  startedAt = Date.now();
  for (const m of metaAccounts) {
    const old = existingById.get(m.metaAccountId);
    if (!old) {
      created.push(m);
      continue;
    }
    const changes = diffMetaAccount(old, m);
    if (Object.keys(changes).length > 0) updated.push({ metaAccountId: m.metaAccountId, changes, meta: m });
  }
  const deleted = metrics.failedRecords > 0
    ? []
    : existingMeta.filter((m) => m.metaAccountId && !incomingById.has(m.metaAccountId));
  metrics.duplicateDetectionMs += Date.now() - startedAt;

  // --- Write metaAdAccounts incrementally (only changed docs) ---
  const ops = [];
  const changedIds = new Set(updated.map((u) => u.metaAccountId));
  for (const m of created) {
    ops.push({
      updateOne: {
        filter: { metaAccountId: m.metaAccountId },
        update: { $set: { ...m, fingerprint: fingerprintMetaAccount(m), importedAt: now }, $setOnInsert: { createdAt: now } },
        upsert: true,
      },
    });
  }
  for (const u of updated) {
    const setObj = { ...u.meta, fingerprint: fingerprintMetaAccount(u.meta), importedAt: now };
    // A bulk pass that couldn't read Funds must not erase previously
    // synced balances.
    preserveKnownPrepaid(existingById.get(u.metaAccountId), setObj);
    ops.push({
      updateOne: {
        filter: { metaAccountId: u.metaAccountId },
        update: { $set: setObj },
      },
    });
  }
  for (const m of metaAccounts) {
    if (changedIds.has(m.metaAccountId)) continue;
    ops.push({
      updateOne: {
        filter: { metaAccountId: m.metaAccountId },
        update: { $set: { importedAt: now } },
      },
    });
  }
  for (const d of deleted) {
    ops.push({ deleteOne: { filter: { metaAccountId: d.metaAccountId } } });
  }
  if (ops.length > 0) {
    startedAt = Date.now();
    await db.collection("metaAdAccounts").bulkWrite(ops, { ordered: false });
    metrics.databaseWriteMs += Date.now() - startedAt;
  }

  // --- Propagate into adAccounts (local source of truth for UI) ---
  startedAt = Date.now();
  const adAccounts = await db.collection("adAccounts").find({
    metaAccountId: { $in: [...incomingById.keys()] },
  }).project({ _id: 1, metaAccountId: 1, uid: 1 }).toArray();
  metrics.databaseReadMs += Date.now() - startedAt;
  const adByMetaId = new Map(adAccounts.map((a) => [a.metaAccountId, a]));

  let adUpdated = 0;
  const adBulk = [];
  for (const u of updated) {
    const ad = adByMetaId.get(u.metaAccountId);
    if (!ad) continue;
    adBulk.push({
      updateOne: { filter: { _id: ad._id }, update: { $set: { ...buildAdAccountPatch(u.meta, u.changes), updatedAt: now } } },
    });
    adUpdated++;
  }
  // A successful Meta response is also a successful synchronization when
  // values did not change. Keep the timestamp truthful and propagate the
  // current Meta snapshot to denormalized fields (guarded: never wipe valid
  // values with undefined/null from a partial response).
  for (const m of metaAccounts) {
    if (changedIds.has(m.metaAccountId)) continue;
    const ad = adByMetaId.get(m.metaAccountId);
    if (!ad) continue;
    adBulk.push({
      updateOne: {
        filter: { _id: ad._id },
        update: {
          $set: {
            lastSyncedAt: now,
            syncStatus: "synced",
            syncError: null,
            updatedAt: now,
            ...buildMetaSnapshotFields(m),
            ...(m.accountStatus !== undefined && m.accountStatus !== null
              ? { status: mapMetaStatusToLocal(m.accountStatus) }
              : {}),
            ...(m.currency !== undefined && m.currency !== null ? { currency: m.currency } : {}),
            ...(m.name !== undefined && m.name !== null
              ? { name: m.name, metaAccountName: m.name }
              : {}),
          },
        },
      },
    });
  }
  if (adBulk.length > 0) {
    startedAt = Date.now();
    await db.collection("adAccounts").bulkWrite(adBulk, { ordered: false });
    metrics.databaseWriteMs += Date.now() - startedAt;
  }

  // Materialize brand-new Meta accounts as adAccounts (non-destructive upsert).
  startedAt = Date.now();
  const newCount = await ensureAdAccountsForMeta(created);
  metrics.databaseWriteMs += Date.now() - startedAt;

  return { created, updated, deleted, adUpdated, newCount };
}

async function emitGranularEvents({ created, updated, deleted }) {
  const at = new Date().toISOString();
  const events = [];
  for (const m of created) {
    events.push({ event: "ad_account.created", payload: { event: "ad_account.created", adAccountId: m.metaAccountId, account: m, syncedAt: at }, metaAccountId: m.metaAccountId });
  }
  for (const u of updated) {
    events.push({ event: "ad_account.updated", payload: { event: "ad_account.updated", adAccountId: u.metaAccountId, changes: u.changes, account: u.meta, syncedAt: at }, metaAccountId: u.metaAccountId });
    if ("name" in u.changes) {
      console.log(`[meta-sync] account renamed: ${u.metaAccountId} -> "${u.meta.name}"`);
    }
  }
  for (const d of deleted) {
    events.push({ event: "ad_account.deleted", payload: { event: "ad_account.deleted", adAccountId: d.metaAccountId, syncedAt: at }, metaAccountId: d.metaAccountId });
  }
  // Scoped delivery: staff channel + assigned owner only (never broadcast
  // account data to every connected browser).
  await emitMetaAccountEvents(events);
}

function newSyncMetrics() {
  return {
    metaApiResponseMs: 0,
    responseJsonParseMs: 0,
    rateUsageWriteMs: 0,
    paginationWallMs: 0,
    databaseReadMs: 0,
    databaseWriteMs: 0,
    duplicateDetectionMs: 0,
    fundingSourceParseMs: 0,
    metaPages: 0,
    recordsReceived: 0,
    processedRecords: 0,
    failedRecords: 0,
    skippedRecords: 0,
    retryCount: 0,
    parseWarningCount: 0,
  };
}

function logSync(event, details) {
  console.log(JSON.stringify({ event: `meta_sync.${event}`, ...details }));
}

async function runFullReconcile(reason = "scheduled", apiSource = reason) {
  const syncId = randomUUID();
  const startTime = Date.now();
  const startedAt = new Date(startTime).toISOString();
  const metrics = newSyncMetrics();
  let businessManagerId = null;
  let lockName = null;
  let lockOwner = null;
  let lockHeartbeat = null;
  const baseLog = { syncId, apiSource, businessManagerId: null, startedAt };
  logSync("started", baseLog);
  const skippedResult = (skipReason, details = {}) => {
    logSync("skipped", {
      ...baseLog,
      businessManagerId,
      completedAt: new Date().toISOString(),
      totalDurationMs: Date.now() - startTime,
      ...metrics,
      status: "skipped",
      failureReason: skipReason,
      ...details,
    });
    return { skipped: true, reason: skipReason, ...details };
  };
  try {
    const backoffMs = await getBackoffRemainingMs();
    if (backoffMs > 0) {
      return skippedResult("backoff", { retryAfterMs: backoffMs });
    }
    lockOwner = randomUUID();
    const lockAcquired = await acquireSyncLock(AUTO_SYNC_LOCK_NAME, 300, lockOwner);
    if (!lockAcquired) {
      lastRunState.state = "locked";
      return skippedResult("locked");
    }
    lockName = AUTO_SYNC_LOCK_NAME;
    lockHeartbeat = setInterval(() => {
      void extendSyncLock(lockName, lockOwner).then((extended) => {
          if (!extended) logSync("lock_renewal_failed", { syncId, apiSource });
      }).catch((error) => {
        logSync("lock_renewal_error", { syncId, apiSource, failureReason: error.message });
      });
    }, 60000);
    lockHeartbeat.unref?.();

    // Cross-process global cooldown: prevent multiple workers/cron hits from
    // firing back-to-back full BM scans immediately after a lock releases.
    if (reason !== "manual" && reason !== "webhook-fallback") {
      const readStartedAt = Date.now();
      const syncState = await getSyncState("bm_ad_accounts").catch(() => null);
      metrics.databaseReadMs += Date.now() - readStartedAt;
      const lastAt = syncState?.lastFullReconcileAt ? new Date(syncState.lastFullReconcileAt).getTime() : 0;
      if (lastAt && Date.now() - lastAt < MIN_AUTO_RECONCILE_GAP_MS) {
        return skippedResult("recent");
      }
    }

    const settings = await getMetaSettings();
    businessManagerId = settings?.businessManagerId || null;
    if (!settings?.accessToken || !settings?.businessManagerId) return skippedResult("not-configured");

    emitToAll("meta-status", { state: "syncing", reason, startedAt: new Date().toISOString() });
    const accounts = await fetchAdAccountsFromBM({ metrics, syncId, apiSource });
    const diff = await applyIncrementalDiff(accounts, metrics);

    const { created, updated, deleted, adUpdated, newCount } = diff;
    const stateWriteStartedAt = Date.now();
    await setSyncState("bm_ad_accounts", {
      lastFullReconcileAt: new Date(),
      lastAccountCount: accounts.length,
      lastSyncedAt: new Date(),
    });
    metrics.databaseWriteMs += Date.now() - stateWriteStartedAt;

    if (created.length > 0 || updated.length > 0 || deleted.length > 0) {
      await emitGranularEvents(diff);
    }

    lastRunState = {
      state: "synced",
      accountCount: accounts.length,
      updatedCount: updated.length,
      createdCount: created.length,
      deletedCount: deleted.length,
      lastRunAt: new Date().toISOString(),
      lastError: null,
    };
    const completedAt = new Date().toISOString();
    const summary = {
      ...baseLog,
      businessManagerId,
      completedAt,
      totalDurationMs: Date.now() - startTime,
      ...metrics,
      accountCount: accounts.length,
      createdCount: created.length,
      updatedCount: updated.length,
      deletedCount: deleted.length,
      adAccountsUpdated: adUpdated,
      adAccountsMaterialized: newCount,
      status: "completed",
      failureReason: null,
    };
    logSync("completed", summary);
    await createSyncLog({
      type: "info",
      message: `[Meta sync ${syncId}] Reconciled ${accounts.length} accounts: ${created.length} created, ${updated.length} updated (${adUpdated} adAccounts), ${deleted.length} removed`,
      duration: summary.totalDurationMs,
      details: summary,
    });
    emitToAll("meta-status", { state: "synced", accountCount: accounts.length, ...lastRunState });
    return { skipped: false, ...diff, accountCount: accounts.length, duration: summary.totalDurationMs, syncId };
  } catch (err) {
    const message = err.message || "Unknown error";
    lastRunState = { ...lastRunState, state: "error", lastError: message, lastRunAt: new Date().toISOString() };
    emitToAll("meta-status", { state: "error", lastError: message });
    const completedAt = new Date().toISOString();
    const failure = {
      ...baseLog,
      businessManagerId,
      completedAt,
      totalDurationMs: Date.now() - startTime,
      ...metrics,
      status: "failed",
      failureReason: message,
      errorCode: err.code || null,
    };
    logSync("failed", failure);
    if (!isRateLimitError(err)) {
      await createSyncLog({
        type: "error",
        message: `[Meta sync ${syncId}] Reconcile failed: ${message}`,
        duration: failure.totalDurationMs,
        details: failure,
      }).catch(() => {});
    }
    return {
      skipped: true,
      reason: "error",
      message,
      code: err.code,
      httpStatus: err.httpStatus,
      retryAfterMs: err.retryAfterMs,
      retryable: err.retryable,
      syncId,
    };
  } finally {
    if (lockHeartbeat) clearInterval(lockHeartbeat);
    if (lockName) await releaseSyncLock(lockName, lockOwner).catch((error) => {
      logSync("lock_release_error", { syncId, apiSource, failureReason: error.message });
    });
  }
}

const drainState = (globalThis.__adBuzzTargetedDrainState ||= { scheduled: false, runningPromise: null });

export async function dispatchAccountSyncQueue({ concurrency = 3, maxJobs = 20 } = {}) {
  if (drainState.runningPromise) {
    return drainState.runningPromise;
  }
  drainState.runningPromise = (async () => {
    try {
      return await drainTargetedQueue({
        concurrency,
        maxJobs,
        getBackoffRemainingMs: () => getBackoffRemainingMs().catch(() => 0),
        claimNextJob: (excludeIds) => claimNextMetaAccountJob(excludeIds),
        runJob: (job) => runPrioritySyncJob(job.metaAccountId, job.source),
        completeJob: (job) => completeMetaSyncJob(job),
        failJob: (job, error, retryAfterMs) => failMetaSyncJob(job, error, retryAfterMs),
      });
    } finally {
      drainState.runningPromise = null;
    }
  })();
  return drainState.runningPromise;
}

function scheduleAccountQueueDrain() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.DISABLE_INLINE_META_DISPATCH === "1") return;
  if (drainState.scheduled) return;
  drainState.scheduled = true;
  const timer = setTimeout(() => {
    drainState.scheduled = false;
    void dispatchAccountSyncQueue().catch((err) => {
      console.error("[meta-sync] Targeted account queue drain error:", err?.message || err);
    });
  }, 25);
  timer.unref?.();
}

const jobDrainState = (globalThis.__adBuzzQueuedJobDrainState ||= { scheduled: false });

// Manual admin actions enqueue a job for the cron worker. When no worker is
// configured yet, run one queued job inline (fire-and-forget, worker-lock
// protected) so "Refresh"/"Sync spend" performs a real Meta sync instead of
// silently queueing forever. The cron worker remains the primary scheduler.
function scheduleQueuedJobDrain() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.DISABLE_INLINE_META_DISPATCH === "1") return;
  if (jobDrainState.scheduled) return;
  jobDrainState.scheduled = true;
  const timer = setTimeout(() => {
    jobDrainState.scheduled = false;
    void runOneQueuedMetaSyncJob().catch((err) => {
      console.error("[meta-sync] Queued job drain error:", err?.message || err);
    });
  }, 25);
  timer.unref?.();
}

export async function requestPrioritySync(
  metaAccountIds,
  source = "webhook",
  { fields = [], dispatch = true, forceNow = false } = {}
) {
  const ids = [...new Set(
    (Array.isArray(metaAccountIds) ? metaAccountIds : [metaAccountIds])
      .map((id) => String(id || "").trim())
      .filter(Boolean)
      .map((id) => (id.startsWith("act_") ? id : `act_${id.replace(/^act_/, "")}`))
  )];
  const priority = source === "webhook" ? 12 : 10;
  const queued = await Promise.all(ids.map((metaAccountId) =>
    enqueueMetaSyncJob({ type: "account", metaAccountId, source, priority, fields, forceNow })
  ));
  if (dispatch && queued.length > 0) {
    scheduleAccountQueueDrain();
  }
  return { queued: queued.length, dispatched: Boolean(dispatch && queued.length > 0), jobIds: queued.map((job) => job.jobId) };
}

async function runPrioritySyncJob(metaAccountId, apiSource) {
  const syncId = randomUUID();
  const metrics = newSyncMetrics();
  logSync("started", { syncId, apiSource, metaAccountId, startedAt: new Date().toISOString() });

  const client = await clientPromise;
  const db = client.db(DB_NAME);

  return executeTargetedAccountSync({
    metaAccountId,
    apiSource,
    syncId,
    metrics,
    acquireLock: (name, ttl, owner) => acquireSyncLock(name, ttl, owner),
    extendLock: (name, owner, ttl) => extendSyncLock(name, owner, ttl),
    releaseLock: (name, owner) => releaseSyncLock(name, owner),
    fetchSingleAccount: (id, ctx) => fetchSingleAdAccountFromMeta(id, ctx),
    readExistingMeta: async (key, fallbackId) => {
      const readStartedAt = Date.now();
      const doc = (await db.collection("metaAdAccounts").findOne({ metaAccountId: key })) ||
        (await db.collection("metaAdAccounts").findOne({ metaAccountId: fallbackId }));
      metrics.databaseReadMs += Date.now() - readStartedAt;
      return doc;
    },
    writeMetaAccount: async (key, setObj, now) => {
      const writeStartedAt = Date.now();
      await db.collection("metaAdAccounts").updateOne(
        { metaAccountId: key },
        { $set: setObj, $setOnInsert: { createdAt: now } },
        { upsert: true }
      );
      metrics.databaseWriteMs += Date.now() - writeStartedAt;
    },
    readExistingAdAccount: async (key) => {
      const readStartedAt = Date.now();
      const ad = await db.collection("adAccounts").findOne({ metaAccountId: key });
      metrics.databaseReadMs += Date.now() - readStartedAt;
      return ad;
    },
    updateAdAccountDoc: async (adId, patch) => {
      const writeStartedAt = Date.now();
      await db.collection("adAccounts").updateOne({ _id: adId }, { $set: patch });
      metrics.databaseWriteMs += Date.now() - writeStartedAt;
    },
    ensureAdAccountDoc: async (fresh) => {
      const writeStartedAt = Date.now();
      await ensureAdAccountsForMeta([fresh]);
      metrics.databaseWriteMs += Date.now() - writeStartedAt;
    },
    emitAccountEvent: (eventName, payload, key) => emitMetaAccountEvent(eventName, payload, key),
    buildPatch: buildAdAccountPatch,
    preservePrepaid: preserveKnownPrepaid,
    onCompletedLog: async (summary) => {
      metrics.recordsReceived = 1;
      metrics.processedRecords = 1;
      const fullSummary = { ...summary, ...metrics };
      logSync("completed", fullSummary);
      await createSyncLog({
        type: "info",
        message: `[Meta sync ${syncId}] Targeted refresh for ${summary.metaAccountId} (${apiSource})`,
        duration: summary.totalDurationMs,
        details: fullSummary,
      });
    },
    onFailedLog: async (summary) => {
      logSync("failed", { ...summary, ...metrics });
    },
  });
}

async function processNextQueuedMetaSyncJob() {
  const job = await claimNextMetaSyncJob({ excludeTypes: ["account"] });
  if (!job) return { processed: false };

  const syncId = randomUUID();
  const startedAt = new Date().toISOString();
  const startTime = Date.now();
  logSync("job_started", {
    syncId,
    jobId: job._id,
    jobType: job.type,
    apiSource: job.source,
    metaAccountId: job.metaAccountId || null,
    startedAt,
    attempt: job.attempts,
  });
  const leaseHeartbeat = setInterval(() => {
    void renewMetaSyncJobLease(job).then((renewed) => {
      if (!renewed) logSync("job_lease_renewal_failed", { jobId: job._id, source: job.source });
    }).catch((error) => {
      logSync("job_lease_renewal_error", { jobId: job._id, source: job.source, failureReason: error.message });
    });
  }, 60000);
  leaseHeartbeat.unref?.();

  try {
    let result;
    if (job.type === "full_reconcile") {
      const reason = job.source === "manual" || job.source === "webhook-fallback" ? job.source : "queued";
      result = await runFullReconcile(reason, job.source);
      if (result?.skipped && result.reason !== "recent") {
        throw Object.assign(new Error(result.message || `Sync skipped (${result.reason}).`), {
          code: result.code || (result.reason === "locked" ? "SYNC_LOCKED" : result.reason === "backoff" ? "META_BACKOFF" : result.reason),
          httpStatus: result.httpStatus,
          retryAfterMs: result.retryAfterMs,
          retryable: result.retryable,
        });
      }
    } else if (job.type === "account") {
      result = await runPrioritySyncJob(job.metaAccountId, job.source);
    } else if (job.type === "spend_sync") {
      result = await syncAllAdAccounts(undefined, job.source);
      if (result?.locked) {
        throw Object.assign(new Error(result.message || "Spend sync is already running."), { code: "SYNC_LOCKED", retryAfterMs: 30000 });
      }
      if (!result?.success) {
        throw Object.assign(new Error(result?.message || "Spend synchronization failed."), {
          code: result.code,
          httpStatus: result.httpStatus,
          retryAfterMs: result.retryAfterMs,
          retryable: result.retryable,
        });
      }
    } else if (job.type === "customer_overview") {
      const { refreshCustomerOverviewInBackground } = await import("./advertising/service.js");
      result = await refreshCustomerOverviewInBackground(job.uid, job.rangeInput || {});
    } else if (job.type === "admin_overview") {
      const { refreshAdminOverviewInBackground } = await import("./advertising/service.js");
      result = await refreshAdminOverviewInBackground(job.rangeInput || {});
    } else if (job.type === "overview_ledger") {
      const { warmAdminOverviewLedger } = await import("./advertising/service.js");
      result = await warmAdminOverviewLedger();
    }

    const status = await completeMetaSyncJob(job);
    logSync("job_completed", {
      syncId,
      jobId: job._id,
      jobType: job.type,
      apiSource: job.source,
      metaAccountId: job.metaAccountId || null,
      startedAt,
      completedAt: new Date().toISOString(),
      totalDurationMs: Date.now() - startTime,
      jobStatus: status,
      recordsReceived: result?.accountCount || result?.recordsReceived || 0,
      processedRecords: result?.processedRecords || result?.successCount || 0,
      failedRecords: result?.failedRecords || result?.errorCount || 0,
      jobAttempt: job.attempts,
      jobRetryCount: Math.max(0, Number(job.attempts || 1) - 1),
      failureReason: null,
    });
    return { processed: true, jobId: job._id, type: job.type, status, result };
  } catch (error) {
    const retryAfterMs = error.retryAfterMs || (isRateLimitError(error) ? await getBackoffRemainingMs().catch(() => 0) : 0);
    const failure = await failMetaSyncJob(job, error, retryAfterMs);
    logSync("job_failed", {
      syncId,
      jobId: job._id,
      apiSource: job.source,
      jobType: job.type,
      metaAccountId: job.metaAccountId || null,
      startedAt,
      completedAt: new Date().toISOString(),
      totalDurationMs: Date.now() - startTime,
      failureReason: error.message,
      jobAttempt: job.attempts,
      jobRetryCount: Math.max(0, Number(job.attempts || 1) - 1),
      jobStatus: failure.status,
      retryAfterMs: failure.retryAfterMs,
    });
    return { processed: true, jobId: job._id, ...failure };
  } finally {
    clearInterval(leaseHeartbeat);
  }
}

export async function runOneQueuedMetaSyncJob() {
  const lockOwner = randomUUID();
  const lockName = "meta_sync_job_worker";
  if (!await acquireSyncLock(lockName, 300, lockOwner)) {
    return { processed: false, workerBusy: true };
  }

  const heartbeat = setInterval(() => {
    void extendSyncLock(lockName, lockOwner).catch((error) => {
      logSync("job_worker_lock_renewal_error", { failureReason: error.message });
    });
  }, 60000);
  heartbeat.unref?.();

  try {
    return await processNextQueuedMetaSyncJob();
  } finally {
    clearInterval(heartbeat);
    await releaseSyncLock(lockName, lockOwner).catch((error) => {
      logSync("job_worker_lock_release_error", { failureReason: error.message });
    });
  }
}

export function getAutoFetchStatus() {
  return { ...lastRunState };
}

export { runFullReconcile, scheduleQueuedJobDrain };
