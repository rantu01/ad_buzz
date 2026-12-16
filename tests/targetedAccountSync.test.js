import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  accountSyncLockName,
  executeTargetedAccountSync,
  drainTargetedQueue,
} from "../lib/targetedAccountSync.js";
import { applyAdAccountRealtimeEvent } from "../lib/adAccountRealtimePatch.js";
import { createMetaTelemetryStore, recordTelemetryEvent, mergeTelemetrySnapshot } from "../lib/metaTelemetry.js";

function makeAccountStore(count = 500) {
  const metaDocs = new Map();
  const adDocs = new Map();
  for (let i = 1; i <= count; i++) {
    const id = `act_${1000 + i}`;
    metaDocs.set(id, {
      metaAccountId: id,
      name: `Account ${i}`,
      accountStatus: 1,
      currency: "USD",
      balance: 0,
      spendCap: 500,
      amountSpent: 100,
      disableReason: null,
      prepaidBalance: null,
      isPrepayAccount: false,
    });
    adDocs.set(id, {
      _id: `db_${i}`,
      metaAccountId: id,
      name: `Account ${i}`,
      status: "active",
      metaStatus: 1,
      metaStatusLabel: "Active",
      health: "healthy",
      spendCap: 500,
      metaSpendCap: 500,
      spent: 100,
      metaAmountSpent: 100,
      remainingBalance: 400,
    });
  }
  return { metaDocs, adDocs };
}

describe("targeted per-account synchronization", () => {
  it("fetches, updates DB, and emits SSE ONLY for the changed account out of 500", async () => {
    const { metaDocs, adDocs } = makeAccountStore(500);
    const locks = new Set();
    const fetchedIds = [];
    const writtenMetaIds = [];
    const updatedAdIds = [];
    const emitted = [];

    const runSyncFor = (targetId, freshOverride) =>
      executeTargetedAccountSync({
        metaAccountId: targetId,
        apiSource: "webhook",
        acquireLock: async (name) => {
          assert.notEqual(name, "auto_meta_sync", "Must use per-account lock, never global auto_meta_sync");
          if (locks.has(name)) return false;
          locks.add(name);
          return true;
        },
        releaseLock: async (name) => {
          locks.delete(name);
        },
        fetchSingleAccount: async (id) => {
          fetchedIds.push(id);
          return freshOverride;
        },
        readExistingMeta: async (key) => metaDocs.get(key) || null,
        writeMetaAccount: async (key, setObj) => {
          writtenMetaIds.push(key);
          metaDocs.set(key, setObj);
        },
        readExistingAdAccount: async (key) => adDocs.get(key) || null,
        updateAdAccountDoc: async (adId, patch) => {
          updatedAdIds.push(adId);
          for (const [k, doc] of adDocs.entries()) {
            if (doc._id === adId) adDocs.set(k, { ...doc, ...patch });
          }
        },
        emitAccountEvent: async (event, payload, key) => {
          emitted.push({ event, payload, key });
        },
        buildPatch: (meta, changes) => ({
          ...(changes.spendCap ? { spendCap: meta.spendCap } : {}),
          ...(changes.accountStatus ? { status: meta.accountStatus === 2 ? "disabled" : "active" } : {}),
          lastSyncedAt: new Date(),
        }),
      });

    // Update ONLY Account A (act_1001)
    await runSyncFor("act_1001", {
      ...metaDocs.get("act_1001"),
      spendCap: 750,
      accountStatus: 2,
    });

    assert.deepEqual(fetchedIds, ["act_1001"]);
    assert.deepEqual(writtenMetaIds, ["act_1001"]);
    assert.deepEqual(updatedAdIds, ["db_1"]);
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].key, "act_1001");
    assert.equal(emitted[0].payload.account.spendCap, 750);
    assert.equal(adDocs.get("act_1001").spendCap, 750);
    assert.equal(adDocs.get("act_1001").status, "disabled");
    // Remaining 499 accounts stayed completely untouched.
    assert.equal(adDocs.get("act_1002").spendCap, 500);
    assert.equal(adDocs.get("act_1500").spendCap, 500);

    // Next update touches ONLY Account B (act_1002)
    await runSyncFor("act_1002", {
      ...metaDocs.get("act_1002"),
      spendCap: 900,
    });
    assert.deepEqual(fetchedIds, ["act_1001", "act_1002"]);
    assert.deepEqual(writtenMetaIds, ["act_1001", "act_1002"]);
    assert.deepEqual(updatedAdIds, ["db_1", "db_2"]);
  });

  it("synchronizes distinct accounts concurrently without blocking and deduplicates in-flight claims", async () => {
    assert.equal(accountSyncLockName("act_101"), "meta_account_sync:act_101");
    assert.notEqual(accountSyncLockName("act_101"), accountSyncLockName("act_102"));

    const queue = [
      { _id: "account:act_101", type: "account", metaAccountId: "act_101", status: "pending" },
      { _id: "account:act_102", type: "account", metaAccountId: "act_102", status: "pending" },
      { _id: "account:act_103", type: "account", metaAccountId: "act_103", status: "pending" },
    ];
    let activeNow = 0;
    let maxConcurrent = 0;
    const ran = [];

    const result = await drainTargetedQueue({
      concurrency: 3,
      maxJobs: 10,
      getBackoffRemainingMs: async () => 0,
      claimNextJob: async (excludeIds) => {
        const next = queue.find((j) => j.status === "pending" && !excludeIds.includes(j.metaAccountId));
        if (!next) return null;
        next.status = "running";
        return next;
      },
      runJob: async (job) => {
        activeNow += 1;
        maxConcurrent = Math.max(maxConcurrent, activeNow);
        await new Promise((r) => setTimeout(r, 20));
        ran.push(job.metaAccountId);
        activeNow -= 1;
      },
      completeJob: async (job) => {
        job.status = "completed";
      },
      failJob: async () => {},
    });

    assert.equal(result.completedCount, 3);
    assert.equal(result.failedCount, 0);
    assert.ok(maxConcurrent >= 2, `Expected concurrent execution across accounts, saw maxConcurrent=${maxConcurrent}`);
    assert.deepEqual(ran.sort(), ["act_101", "act_102", "act_103"]);
  });

  it("stops draining immediately when Meta rate-limit backoff triggers", async () => {
    const queue = [
      { _id: "account:act_201", type: "account", metaAccountId: "act_201", status: "pending" },
      { _id: "account:act_202", type: "account", metaAccountId: "act_202", status: "pending" },
    ];
    let backoffActive = false;
    const failed = [];

    const result = await drainTargetedQueue({
      concurrency: 1,
      maxJobs: 10,
      getBackoffRemainingMs: async () => (backoffActive ? 60000 : 0),
      claimNextJob: async (excludeIds) => {
        const next = queue.find((j) => j.status === "pending" && !excludeIds.includes(j.metaAccountId));
        if (!next) return null;
        next.status = "running";
        return next;
      },
      runJob: async () => {
        backoffActive = true;
        throw Object.assign(new Error("Rate limit hit"), { code: "META_BACKOFF", retryAfterMs: 60000 });
      },
      completeJob: async () => {},
      failJob: async (job, err, retryAfterMs) => {
        failed.push({ id: job.metaAccountId, retryAfterMs, message: err.message });
      },
    });

    assert.equal(result.skippedBackoff, true);
    assert.equal(failed.length, 1);
    assert.equal(failed[0].id, "act_201");
    assert.equal(queue[1].status, "pending", "Second account was not hit during active backoff");
  });

  it("patches ONLY the updated account row in frontend cache while preserving all other row references", () => {
    const { adDocs } = makeAccountStore(500);
    const rows = [...adDocs.values()];
    const row2Before = rows[1];
    const row500Before = rows[499];

    const updatedRows = applyAdAccountRealtimeEvent(rows, "ad_account.updated", {
      adAccountId: "act_1001",
      changes: { spendCap: 850, accountStatus: 2 },
      account: {
        metaAccountId: "act_1001",
        spendCap: 850,
        amountSpent: 150,
        accountStatus: 2,
      },
      syncedAt: "2026-12-16T16:45:00.000Z",
    });

    assert.equal(updatedRows.length, 500);
    assert.notEqual(updatedRows[0], rows[0]);
    assert.equal(updatedRows[0].metaSpendCap, 850);
    assert.equal(updatedRows[0].spendCap, 850);
    assert.equal(updatedRows[0].remainingBalance, 700);
    assert.equal(updatedRows[0].status, "disabled");
    assert.equal(updatedRows[0].metaStatus, 2);
    assert.equal(updatedRows[0].metaStatusLabel, "Disabled");
    assert.equal(updatedRows[0].health, "at-risk");
    assert.equal(updatedRows[0].lastSyncedAt, "2026-12-16T16:45:00.000Z");

    // Every other row keeps exact reference identity (no table re-render/reset).
    assert.equal(updatedRows[1], row2Before);
    assert.equal(updatedRows[499], row500Before);
  });

  it("records per-account API call telemetry accurately", () => {
    const store = createMetaTelemetryStore();
    recordTelemetryEvent(store, { endpoint: "single_ad_account", metaAccountId: "act_990011", ok: true });
    recordTelemetryEvent(store, { endpoint: "single_ad_account", metaAccountId: "act_990011", ok: false, rateLimited: true });
    recordTelemetryEvent(store, { endpoint: "single_ad_account", metaAccountId: "act_990022", ok: true });

    const snap = mergeTelemetrySnapshot(store);
    assert.equal(snap.totalCalls, 3);
    assert.equal(snap.errorCalls, 1);
    assert.equal(snap.rateLimitCalls, 1);
    assert.equal(snap.accounts.act_990011.calls, 2);
    assert.equal(snap.accounts.act_990011.errors, 1);
    assert.equal(snap.accounts.act_990011.rateLimits, 1);
    assert.equal(snap.accounts.act_990022.calls, 1);
    assert.equal(snap.accounts.act_990022.errors, 0);
  });
});
