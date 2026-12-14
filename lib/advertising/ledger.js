// Daily insights ledger for instant advertising overview rendering & filter switching.
//
// Stores per-account daily spend, daily platform breakdown, and campaign counts
// inside the existing isolated `adAdvertisingCache` collection (plus an in-process
// RAM mirror) so both Admin and Customer overview pages can compute any preset or
// custom date range in milliseconds without fanning out hundreds of Meta calls.

import { getCachedEntry, setCachedEntry, deleteCachedEntries } from "./models";
import { graphBatch, graphBatchPaged } from "./metaClient";
import { getCacheTtlMs, normalizeAccountId } from "./constants";
import { isoDate, addDays } from "./dateRange";
import { acquireSyncLock, releaseSyncLock } from "@/lib/metaApiService";
import { getSharedBackoffRemaining } from "./errors";
import {
  getLedgerWindow,
  isRangeCoveredByLedger,
  canServeLedgerForRange,
  aggregateLedgerForAccounts,
  mergeIncrementalLedgerData,
} from "./ledgerMath";

export {
  getLedgerWindow,
  isRangeCoveredByLedger,
  canServeLedgerForRange,
  aggregateLedgerForAccounts,
  mergeIncrementalLedgerData,
};

export const LEDGER_CACHE_KEY = "overview:daily-ledger:v1";
const LEDGER_MEM_TTL_MS = 30 * 1000;
const LEDGER_FULL_REBUILD_MS = 12 * 60 * 60 * 1000;
export const OVERVIEW_STALE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const memState = (globalThis.__adBuzzAdvLedger ||= {
  ledger: null,
  loadedAt: 0,
  inFlightBuild: null,
  inFlightRefresh: null,
});

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function money(value) {
  return Math.round(num(value) * 100) / 100;
}

export function isLedgerStale(ledger, now = Date.now()) {
  if (!ledger?.recentRefreshedAt) return true;
  const age = now - new Date(ledger.recentRefreshedAt).getTime();
  return !Number.isFinite(age) || age >= getCacheTtlMs();
}

export function clearInMemoryLedger() {
  memState.ledger = null;
  memState.loadedAt = 0;
}

export async function getDailyLedger() {
  if (memState.ledger && Date.now() - memState.loadedAt < LEDGER_MEM_TTL_MS) {
    return memState.ledger;
  }
  const hit = await getCachedEntry(LEDGER_CACHE_KEY).catch(() => null);
  if (hit?.payload?.accounts) {
    memState.ledger = hit.payload;
    memState.loadedAt = Date.now();
    return hit.payload;
  }
  return null;
}

async function saveDailyLedger(ledger) {
  memState.ledger = ledger;
  memState.loadedAt = Date.now();
  await Promise.all([
    setCachedEntry(LEDGER_CACHE_KEY, ledger, OVERVIEW_STALE_MAX_AGE_MS).catch(() => null),
    deleteCachedEntries("overview:admin:").catch(() => null),
    deleteCachedEntries("overview:customer:").catch(() => null),
  ]);
  return ledger;
}

function shouldQuerySpend(account) {
  if (!account?.metaAccountId) return false;
  if (account.amountSpent == null) return true;
  return num(account.amountSpent) > 0 || account.accountStatus === 1;
}

/**
 * Fetch daily spend, daily platform breakdown, and campaign counts for a list
 * of accounts over `[since, until]` using Meta Graph Batch API.
 */
async function fetchLedgerSlice(accounts, { since, until, includeCampaigns = true, skipSpendIds = new Set(), maxPages = 5 } = {}) {
  const timeRange = { since, until };
  const dailyReqs = [];
  const platReqs = [];
  const campReqs = [];

  for (const acc of accounts) {
    const id = normalizeAccountId(acc?.metaAccountId);
    if (!id || !acc?.metaAccountId) continue;
    if (!skipSpendIds.has(id) && shouldQuerySpend(acc)) {
      dailyReqs.push({
        id,
        path: `${acc.metaAccountId}/insights`,
        params: { level: "account", fields: "spend", time_increment: 1, limit: 500, time_range: timeRange },
      });
      platReqs.push({
        id,
        path: `${acc.metaAccountId}/insights`,
        params: { level: "account", fields: "spend", breakdowns: "publisher_platform", time_increment: 1, limit: 500, time_range: timeRange },
      });
    }
    if (includeCampaigns) {
      campReqs.push({
        id,
        path: `${acc.metaAccountId}/campaigns`,
        params: {
          fields: "id",
          limit: 1,
          summary: "total_count",
          filtering: [{ field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED", "ARCHIVED"] }],
        },
      });
    }
  }

  // Execute edges sequentially with bounded batch concurrency so we do not
  // burst 12 parallel 50-call Batch POSTs into Meta simultaneously.
  const dailyRes = dailyReqs.length ? await graphBatchPaged(dailyReqs, { maxPages, concurrency: 2, key: "meta" }) : [];
  if (await getSharedBackoffRemaining("meta") > 0) {
    return { updates: {}, successCount: 0 };
  }
  const platRes = platReqs.length ? await graphBatchPaged(platReqs, { maxPages, concurrency: 2, key: "meta" }) : [];
  if (await getSharedBackoffRemaining("meta") > 0) {
    return { updates: {}, successCount: 0 };
  }
  const campRes = campReqs.length ? await graphBatch(campReqs, { concurrency: 2, key: "meta" }) : [];

  const updates = {};
  const ensure = (id) => (updates[id] ||= { d: {}, p: {}, c: undefined, u: false });
  let successCount = 0;

  for (const acc of accounts) {
    const id = normalizeAccountId(acc?.metaAccountId);
    if (id && !shouldQuerySpend(acc) && !skipSpendIds.has(id)) {
      ensure(id);
    }
  }

  dailyReqs.forEach((req, idx) => {
    const res = dailyRes[idx];
    const entry = ensure(req.id);
    if (!res?.ok) {
      if (res?.error?.type === "permission") entry.u = true;
      return;
    }
    successCount++;
    for (const row of res.rows || []) {
      const date = String(row.date_start || "");
      const sp = num(row.spend);
      if (date && sp > 0) entry.d[date] = money((entry.d[date] || 0) + sp);
    }
  });

  platReqs.forEach((req, idx) => {
    const res = platRes[idx];
    const entry = ensure(req.id);
    if (!res?.ok) {
      if (res?.error?.type === "permission") entry.u = true;
      return;
    }
    successCount++;
    for (const row of res.rows || []) {
      const date = String(row.date_start || "");
      const plat = String(row.publisher_platform || "unknown");
      const sp = num(row.spend);
      if (!date || sp <= 0) continue;
      entry.p[date] ||= {};
      entry.p[date][plat] = money((entry.p[date][plat] || 0) + sp);
    }
  });

  campReqs.forEach((req, idx) => {
    const res = campRes[idx];
    const entry = ensure(req.id);
    if (!res?.ok) {
      if (res?.error?.type === "permission") entry.u = true;
      else entry.c = null;
      return;
    }
    successCount++;
    const total = Number(res.data?.summary?.total_count);
    entry.c = Number.isFinite(total) ? total : null;
  });

  return { updates, successCount };
}

/**
 * Direct batched overview fetch for a single `[since, until]` window (non-daily).
 * Used when the ledger is cold or a custom range falls outside the ledger window.
 */
export async function fetchRangeDirectBatch(accounts, range, { includeCampaigns = true } = {}) {
  const timeRange = { since: range.since, until: range.until };
  const insightReqs = [];
  const platReqs = [];
  const campReqs = [];

  for (const acc of accounts || []) {
    const id = normalizeAccountId(acc?.metaAccountId);
    if (!id || !acc?.metaAccountId) continue;
    if (shouldQuerySpend(acc)) {
      insightReqs.push({
        id,
        path: `${acc.metaAccountId}/insights`,
        params: { level: "account", fields: "spend", limit: 500, time_range: timeRange },
      });
      platReqs.push({
        id,
        path: `${acc.metaAccountId}/insights`,
        params: { level: "account", fields: "spend", breakdowns: "publisher_platform", limit: 500, time_range: timeRange },
      });
    }
    if (includeCampaigns) {
      campReqs.push({
        id,
        path: `${acc.metaAccountId}/campaigns`,
        params: {
          fields: "id",
          limit: 1,
          summary: "total_count",
          filtering: [{ field: "effective_status", operator: "IN", value: ["ACTIVE", "PAUSED", "ARCHIVED"] }],
        },
      });
    }
  }

  const insightRes = insightReqs.length ? await graphBatch(insightReqs, { concurrency: 2, key: "meta" }) : [];
  const platRes = platReqs.length && (await getSharedBackoffRemaining("meta")) === 0
    ? await graphBatch(platReqs, { concurrency: 2, key: "meta" })
    : [];
  const campRes = campReqs.length && (await getSharedBackoffRemaining("meta")) === 0
    ? await graphBatch(campReqs, { concurrency: 2, key: "meta" })
    : [];

  const accountSpends = new Map();
  let totalSpend = 0;
  let spendAvailable = accounts.length === 0;
  insightReqs.forEach((req, idx) => {
    const res = insightRes[idx];
    if (!res?.ok) return;
    spendAvailable = true;
    const rows = Array.isArray(res.data?.data) ? res.data.data : [];
    const sp = money(rows.reduce((s, r) => s + num(r.spend), 0));
    accountSpends.set(req.id, sp);
    totalSpend += sp;
  });
  for (const acc of accounts || []) {
    const id = normalizeAccountId(acc?.metaAccountId);
    if (id && !shouldQuerySpend(acc)) {
      accountSpends.set(id, 0);
      spendAvailable = true;
    }
  }

  const platformMap = new Map();
  platReqs.forEach((req, idx) => {
    const res = platRes[idx];
    if (!res?.ok) return;
    for (const row of res.data?.data || []) {
      const key = String(row.publisher_platform || "unknown");
      platformMap.set(key, (platformMap.get(key) || 0) + num(row.spend));
    }
  });
  const roundedTotalSpend = money(totalSpend);
  const platforms = [...platformMap.entries()]
    .map(([key, spend]) => ({
      key,
      spend: money(spend),
      pct: roundedTotalSpend > 0 ? money((spend / roundedTotalSpend) * 100) : 0,
    }))
    .sort((a, b) => b.spend - a.spend);

  let totalCampaigns = 0;
  let hasCampaignCount = false;
  let campaignAccountsUnavailable = 0;
  campReqs.forEach((_, idx) => {
    const res = campRes[idx];
    const total = res?.ok ? Number(res.data?.summary?.total_count) : NaN;
    if (Number.isFinite(total)) {
      totalCampaigns += total;
      hasCampaignCount = true;
    } else {
      campaignAccountsUnavailable++;
    }
  });

  return {
    totalSpend: roundedTotalSpend,
    spendAvailable,
    accountSpends,
    platforms,
    totalCampaigns: hasCampaignCount ? totalCampaigns : null,
    campaignAccountsQueried: campReqs.length,
    campaignAccountsUnavailable,
  };
}

const ADV_LEDGER_LOCK = "adv_ledger_sync";

export async function buildFullLedger(accounts) {
  if (memState.inFlightBuild) return memState.inFlightBuild;
  memState.inFlightBuild = (async () => {
    if (await getSharedBackoffRemaining("meta") > 0) {
      return (await getDailyLedger()) || null;
    }
    const locked = await acquireSyncLock(ADV_LEDGER_LOCK, 180).catch(() => true);
    if (!locked) {
      return (await getDailyLedger()) || null;
    }
    try {
      const window = getLedgerWindow();
      const { updates, successCount } = await fetchLedgerSlice(accounts, {
        since: window.since,
        until: window.until,
        includeCampaigns: true,
        maxPages: 5,
      });
      if (accounts.length > 0 && successCount === 0) {
        throw new Error("Meta API did not return data for any ad account.");
      }
      const ledger = {
        version: 1,
        coveredSince: window.since,
        coveredUntil: window.until,
        builtAt: new Date().toISOString(),
        recentRefreshedAt: new Date().toISOString(),
        accounts: updates,
      };
      await saveDailyLedger(ledger);
      return ledger;
    } finally {
      if (locked) await releaseSyncLock(ADV_LEDGER_LOCK).catch(() => {});
    }
  })();
  try {
    return await memState.inFlightBuild;
  } finally {
    memState.inFlightBuild = null;
  }
}

export async function refreshRecentLedger(allAccounts, { accountIds = null, days = 4, includeCampaigns = true, forceRetryUnavailable = false } = {}) {
  const isGlobal = !Array.isArray(accountIds);
  if (isGlobal && memState.inFlightRefresh) return memState.inFlightRefresh;

  const task = (async () => {
    if (await getSharedBackoffRemaining("meta") > 0) {
      return (await getDailyLedger()) || null;
    }
    const existing = await getDailyLedger();
    const window = getLedgerWindow();
    if (!existing || existing.coveredSince > window.since || existing.coveredUntil < isoDate(addDays(new Date(), -30))) {
      return buildFullLedger(allAccounts);
    }

    const locked = isGlobal ? await acquireSyncLock(ADV_LEDGER_LOCK, 180).catch(() => true) : true;
    if (isGlobal && !locked) {
      return existing;
    }
    try {
      const recentSince = isoDate(addDays(new Date(), -(Math.max(1, days) - 1)));
      const lookbackSince = existing.coveredUntil < recentSince ? existing.coveredUntil : recentSince;
      const recentSpendCutoff = isoDate(addDays(new Date(), -14));

      const targetIdSet = accountIds ? new Set(accountIds.map(normalizeAccountId).filter(Boolean)) : null;
      const targets = (allAccounts || []).filter((acc) => {
        const id = normalizeAccountId(acc?.metaAccountId);
        if (!id) return false;
        if (targetIdSet && !targetIdSet.has(id)) return false;
        const entry = existing.accounts[id];
        if (!forceRetryUnavailable && entry?.u && !targetIdSet) return false;
        if (targetIdSet || !entry) return true;
        if (acc.accountStatus === 1) return true;
        // Include recently active accounts even if just paused/disabled.
        return Object.entries(entry.d || {}).some(([dt, val]) => dt >= recentSpendCutoff && num(val) > 0);
      });

      if (!targets.length) {
        const touched = { ...existing, recentRefreshedAt: new Date().toISOString(), coveredUntil: window.until };
        await saveDailyLedger(touched);
        return touched;
      }

      // For brand-new accounts missing from the ledger, fetch the full window.
      const brandNew = targets.filter((acc) => !existing.accounts[normalizeAccountId(acc.metaAccountId)]);
      const incremental = targets.filter((acc) => Boolean(existing.accounts[normalizeAccountId(acc.metaAccountId)]));

      let merged = existing;
      if (brandNew.length) {
        const { updates, successCount } = await fetchLedgerSlice(brandNew, {
          since: window.since,
          until: window.until,
          includeCampaigns,
          maxPages: 5,
        });
        if (successCount > 0) {
          merged = mergeIncrementalLedgerData(merged, { since: window.since, until: window.until, updates });
        }
      }
      if (incremental.length) {
        const { updates, successCount } = await fetchLedgerSlice(incremental, {
          since: lookbackSince,
          until: window.until,
          includeCampaigns,
          maxPages: 2,
        });
        if (successCount > 0) {
          merged = mergeIncrementalLedgerData(merged, { since: lookbackSince, until: window.until, updates });
        }
      }

      await saveDailyLedger(merged);
      return merged;
    } finally {
      if (isGlobal && locked) await releaseSyncLock(ADV_LEDGER_LOCK).catch(() => {});
    }
  })();

  if (!isGlobal) return task;
  memState.inFlightRefresh = task;
  try {
    return await task;
  } finally {
    memState.inFlightRefresh = null;
  }
}

export async function warmAdvertisingOverviewLedger(getAccountsFn, { incrementalOnly = false } = {}) {
  const existing = await getDailyLedger();
  const window = getLedgerWindow();
  const needsFull = !existing
    || !existing.coveredSince
    || existing.coveredSince > window.since
    || !existing.builtAt
    || Date.now() - new Date(existing.builtAt).getTime() >= LEDGER_FULL_REBUILD_MS;

  if (needsFull && !incrementalOnly) {
    const accounts = await getAccountsFn();
    return buildFullLedger(accounts);
  }
  if (!existing) {
    const accounts = await getAccountsFn();
    return buildFullLedger(accounts);
  }
  if (isLedgerStale(existing) || existing.coveredUntil < window.until) {
    const accounts = await getAccountsFn();
    return refreshRecentLedger(accounts);
  }
  return existing;
}
