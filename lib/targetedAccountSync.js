import { randomUUID } from "node:crypto";
import { diffMetaAccount, fingerprintMetaAccount, isRateLimitError } from "./syncMath.js";

export function accountSyncLockName(metaAccountId) {
  return `meta_account_sync:${String(metaAccountId || "").trim()}`;
}

/**
 * Executes targeted synchronization for exactly ONE Meta Ad Account under a
 * per-account lock (`meta_account_sync:<metaAccountId>`), ensuring:
 * - No global BM lock blocks independent accounts from syncing in parallel.
 * - Only that account is fetched from Meta, written to DB, and pushed via SSE.
 */
export async function executeTargetedAccountSync({
  metaAccountId,
  apiSource = "webhook",
  syncId = randomUUID(),
  metrics = null,
  acquireLock,
  extendLock,
  releaseLock,
  fetchSingleAccount,
  readExistingMeta,
  writeMetaAccount,
  readExistingAdAccount,
  updateAdAccountDoc,
  ensureAdAccountDoc,
  emitAccountEvent,
  buildPatch,
  preservePrepaid,
  onCompletedLog,
  onFailedLog,
}) {
  const startedAt = new Date().toISOString();
  const startTime = Date.now();
  const lockOwner = randomUUID();
  const lockName = accountSyncLockName(metaAccountId);

  const locked = await acquireLock(lockName, 120, lockOwner);
  if (!locked) {
    throw Object.assign(new Error(`Sync already running for ${metaAccountId}.`), {
      code: "SYNC_LOCKED",
      retryAfterMs: 5000,
    });
  }

  const lockHeartbeat = extendLock
    ? setInterval(() => {
        void extendLock(lockName, lockOwner, 120).catch(() => {});
      }, 45000)
    : null;
  lockHeartbeat?.unref?.();

  try {
    const fresh = await fetchSingleAccount(metaAccountId, { metrics, syncId, apiSource });
    const key = fresh.metaAccountId || metaAccountId;

    const old = await readExistingMeta(key, metaAccountId);
    const changes = old ? diffMetaAccount(old, fresh) : { ...fresh };
    const isNew = !old;
    const now = new Date();
    const setObj = {
      ...fresh,
      metaAccountId: key,
      fingerprint: fingerprintMetaAccount(fresh),
      importedAt: now,
    };
    if (preservePrepaid) preservePrepaid(old, setObj);

    await writeMetaAccount(key, setObj, now);

    const ad = await readExistingAdAccount(key);
    if (ad && Object.keys(changes).length > 0) {
      const changeMask = isNew
        ? { name: 1, currency: 1, accountStatus: 1, spendCap: 1, amountSpent: 1, prepaidBalance: 1, isPrepayAccount: 1 }
        : changes;
      await updateAdAccountDoc(ad._id, {
        ...buildPatch(fresh, changeMask),
        updatedAt: now,
      });
    } else if (ad) {
      await updateAdAccountDoc(ad._id, {
        lastSyncedAt: now,
        syncStatus: "synced",
        syncError: null,
        updatedAt: now,
      });
    } else if (ensureAdAccountDoc) {
      await ensureAdAccountDoc(fresh);
    }

    const syncedAt = now.toISOString();
    const eventName = isNew ? "ad_account.created" : "ad_account.updated";
    const payload = isNew
      ? { event: eventName, adAccountId: key, account: fresh, syncedAt }
      : { event: eventName, adAccountId: key, changes, account: fresh, syncedAt };

    await emitAccountEvent(eventName, payload, key);

    const summary = {
      syncId,
      apiSource,
      metaAccountId: key,
      startedAt,
      completedAt: syncedAt,
      totalDurationMs: Date.now() - startTime,
      changedFields: Object.keys(changes),
      isNew,
      status: "completed",
      failureReason: null,
    };
    if (onCompletedLog) await onCompletedLog(summary);
    return summary;
  } catch (error) {
    const summary = {
      syncId,
      apiSource,
      metaAccountId,
      startedAt,
      completedAt: new Date().toISOString(),
      totalDurationMs: Date.now() - startTime,
      status: "failed",
      failureReason: error.message,
    };
    if (onFailedLog) await onFailedLog(summary);
    throw error;
  } finally {
    if (lockHeartbeat) clearInterval(lockHeartbeat);
    await Promise.resolve(releaseLock(lockName, lockOwner)).catch(() => {});
  }
}

/**
 * Bounded concurrent dispatcher for independent per-account queue jobs.
 * Account A never blocks Account B, while duplicate in-flight claims for the
 * same account are prevented and global Meta backoff stops all slots cleanly.
 */
export async function drainTargetedQueue({
  concurrency = 3,
  maxJobs = 20,
  getBackoffRemainingMs,
  claimNextJob,
  runJob,
  completeJob,
  failJob,
  isRateLimit = isRateLimitError,
}) {
  const safeConcurrency = Math.max(1, Math.min(Number(concurrency) || 3, 5));
  const safeMaxJobs = Math.max(1, Number(maxJobs) || 20);
  const inFlightAccounts = new Set();
  const processedAccounts = [];
  let claimedCount = 0;
  let completedCount = 0;
  let failedCount = 0;
  let skippedBackoff = false;
  let stopAll = false;

  async function worker() {
    while (!stopAll) {
      if (claimedCount >= safeMaxJobs) return;
      const backoffMs = await Promise.resolve(getBackoffRemainingMs?.()).catch(() => 0);
      if (backoffMs > 0) {
        skippedBackoff = true;
        stopAll = true;
        return;
      }

      const job = await claimNextJob([...inFlightAccounts]);
      if (!job) return;

      const acctId = job.metaAccountId;
      if (acctId && inFlightAccounts.has(acctId)) {
        await failJob(job, Object.assign(new Error("Account already draining in worker."), { code: "SYNC_LOCKED", retryAfterMs: 3000 }), 3000);
        continue;
      }

      claimedCount += 1;
      if (acctId) inFlightAccounts.add(acctId);
      try {
        await runJob(job);
        await completeJob(job);
        completedCount += 1;
        if (acctId) processedAccounts.push(acctId);
      } catch (error) {
        failedCount += 1;
        const rateLimit = isRateLimit(error) || error?.code === "META_BACKOFF";
        const retryAfterMs = error?.retryAfterMs || (rateLimit ? (await Promise.resolve(getBackoffRemainingMs?.()).catch(() => 60000)) : 0);
        await failJob(job, error, retryAfterMs);
        if (rateLimit) {
          skippedBackoff = true;
          stopAll = true;
        }
      } finally {
        if (acctId) inFlightAccounts.delete(acctId);
      }
    }
  }

  await Promise.all(Array.from({ length: safeConcurrency }, () => worker()));
  return {
    processedCount: completedCount + failedCount,
    completedCount,
    failedCount,
    skippedBackoff,
    processedAccounts,
  };
}
