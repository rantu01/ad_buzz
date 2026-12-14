// Business service for the Advertising Management System.
//
// Access control is enforced here, on the server: a customer's account list
// comes from existing assignments (read-only) plus the NEW isolated
// assignments collection. Client-supplied account ids are always checked
// against that list before any Meta call is made.

import {
  readCustomerAdAccounts,
  readAllAdAccounts,
  readMetaAdAccounts,
  readCustomerTopUps,
  countCustomerRequests,
  countAllRequests,
  getCachedEntry,
  readCustomerRequestSummaries,
  getAdvertisingAssignments,
  getActiveAssignment,
  getLastSuccessfulSync,
  getAdvertisingSyncLogs,
  getAdvertisingSettings,
  saveAdvertisingSettings,
  searchCustomers,
  deleteCachedEntries,
  setCachedEntry,
} from "./models";
import { getCachedOrFetch } from "./cache";
import { invalidateAdvertisingConfigCache } from "./configCache";
import { signVideoProxyUrl } from "../videoProxyAuth";
import {
  getDailyLedger,
  canServeLedgerForRange,
  isLedgerStale,
  aggregateLedgerForAccounts,
  fetchRangeDirectBatch,
  refreshRecentLedger,
  warmAdvertisingOverviewLedger,
  OVERVIEW_STALE_MAX_AGE_MS,
} from "./ledger";
import {
  getAccessibleAdAccounts,
  getAdAccount,
  getCampaigns,
  getAdSets,
  getAds,
  getInsights,
  getAdPreviewData,
  getBreakdown,
  getListPage,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from "./metaClient";
import { toCreativePreview } from "./creative";
import { getCacheTtlMs, META_ACCOUNT_STATUS, normalizeAccountId, DEFAULT_META_API_VERSION } from "./constants";
import { toPublicError } from "./errors";
import { getCredentialStatus } from "./credentials";
import { testMetaConnection } from "./metaClient";
import { isoDate, addDays, resolveDateRange, previousRange } from "./dateRange";

export { resolveDateRange, previousRange };

const PURCHASE_TYPES = new Set(["purchase", "omni_purchase", "website_purchase"]);

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function money(value) {
  return Math.round(num(value) * 100) / 100;
}

async function mapLimit(items, limit, mapper) {
  const out = new Array(items.length);
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const i = index++;
      try {
        out[i] = { ok: true, value: await mapper(items[i], i) };
      } catch (err) {
        out[i] = { ok: false, error: toPublicError(err) };
      }
    }
  });
  await Promise.all(workers);
  return out;
}

/** mapLimit wrapper with the same "null on error" semantics as `x.catch(() => null)`. */
async function boundedMap(items, limit, mapper) {
  const results = await mapLimit(items, limit, mapper);
  return results.map((result) => (result.ok ? result.value : null));
}

/* ------------------- Account context & authorization ------------------- */

// A single advertising page asks for the same account context two to four
// times (selector + per-endpoint authorization). Memoize the normalized lists
// briefly so those reads collapse into one. globalThis keeps one memo per
// process even though Next bundles each route handler separately.
const ACCOUNT_MEMO_TTL_MS = 20 * 1000;
const accountMemo = (globalThis.__adBuzzAdvAccountMemo ||= new Map());
const viewMemo = (globalThis.__adBuzzAdvViewMemo ||= new Map());

function memoized(key, store, compute) {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ACCOUNT_MEMO_TTL_MS) return hit.value;
  let pending = store.get(`${key}:pending`);
  if (!pending) {
    pending = Promise.resolve().then(compute).then((value) => {
      store.set(key, { value, at: Date.now() });
      store.delete(`${key}:pending`);
      return value;
    }).catch((err) => {
      store.delete(`${key}:pending`);
      throw err;
    });
    store.set(`${key}:pending`, pending);
  }
  return pending;
}

function memoizedAccounts(key, compute) {
  return memoized(key, accountMemo, compute);
}

function memoizedView(key, compute) {
  return memoized(key, viewMemo, compute);
}

/**
 * Invalidate every cached view that can change when assignments, campaign
 * state or account metadata change. Called by write routes only.
 */
export async function invalidateAdvertisingCaches({ uid = null, accountId = null } = {}) {
  viewMemo.clear();
  accountMemo.delete("staff");
  if (uid) accountMemo.delete(`customer:${String(uid)}`);
  else for (const key of [...accountMemo.keys()]) if (String(key).startsWith("customer:")) accountMemo.delete(key);

  await deleteCachedEntries("overview:admin:");
  await deleteCachedEntries(uid ? `overview:customer:${String(uid)}:` : "overview:customer:");

  if (accountId) {
    const id = normalizeAccountId(accountId);
    if (id) {
      // Cache keys are namespaced (`insights:`, `series:`, `campaigns:`, ...).
      // A bare numeric-id prefix matched none of them, so a status change
      // used to leave stale data until the TTL expired. Clear only this
      // account's keys, concurrently, instead of the whole cache.
      await Promise.all([
        deleteCachedEntries(`insights:${id}:`),
        deleteCachedEntries(`series:${id}:`),
        deleteCachedEntries(`campaigns:${id}:`),
        deleteCachedEntries(`adsets:${id}:`),
        deleteCachedEntries(`ads:${id}:`),
        deleteCachedEntries(`account:${id}`),
        deleteCachedEntries(`platform:${id}:`),
        deleteCachedEntries(`campaigncount:${id}`),
      ]);
    }
    // Breakdown keys are `breakdown:<type>:<accountId>:...`, so an id prefix
    // cannot reach them. Clear that small keyspace on any account write.
    await deleteCachedEntries("breakdown:");
  }
}

function enrichAccount(local, metaMap) {
  const meta = local.metaAccountId ? metaMap.get(normalizeAccountId(local.metaAccountId)) || metaMap.get(String(local.metaAccountId)) : null;
  const code = Number(meta?.accountStatus ?? local.metaStatus ?? null);
  const statusInfo = META_ACCOUNT_STATUS[code] || null;
  const health = statusInfo?.health || (String(local.syncStatus || "").toLowerCase() === "error" ? "warning" : "unknown");
  return {
    id: String(local._id),
    metaAccountId: local.metaAccountId || (normalizeAccountId(local.accountId) ? `act_${normalizeAccountId(local.accountId)}` : null),
    name: meta?.name || local.metaAccountName || local.name || "Unnamed account",
    localName: local.name || "",
    accountStatus: Number.isFinite(code) ? code : null,
    statusLabel: statusInfo?.label || local.status || "Unknown",
    health,
    currency: meta?.currency || local.currency || "USD",
    balance: meta?.balance ?? local.balance ?? null,
    spendCap: meta?.spendCap ?? local.spendCap ?? null,
    amountSpent: meta?.amountSpent ?? local.spent ?? null,
    disableReason: meta?.disableReason || null,
    prepaidBalance: meta?.prepaidBalance ?? local.prepaidBalance ?? null,
    prepaidBalanceStatus: meta?.prepaidBalanceStatus || local.prepaidBalanceStatus || "unavailable",
    isPrepayAccount: meta?.isPrepayAccount ?? local.isPrepayAccount ?? null,
    syncStatus: local.syncStatus || null,
    syncError: local.syncError || null,
    lastSyncedAt: meta?.importedAt || local.lastSyncedAt || null,
    assignmentSource: local.assignmentSource || "existing",
    assignedAt: local.assignedAt || null,
    uid: local.uid || null,
    email: local.email || null,
  };
}

async function buildMetaMap() {
  const metas = await readMetaAdAccounts();
  const map = new Map();
  for (const m of metas) {
    const key = normalizeAccountId(m.metaAccountId);
    if (key) map.set(key, m);
    map.set(String(m.metaAccountId), m);
  }
  return map;
}

/** Every account the given customer is allowed to see. */
export async function getCustomerAccounts(uid) {
  if (!uid) return [];
  return memoizedAccounts(`customer:${String(uid)}`, () => buildCustomerAccounts(uid));
}

async function buildCustomerAccounts(uid) {
  const [local, assignments, metas] = await Promise.all([
    readCustomerAdAccounts(uid),
    getAdvertisingAssignments({ uid: String(uid), active: true }),
    buildMetaMap(),
  ]);
  const seen = new Set();
  const list = [];

  for (const acc of local) {
    const id = normalizeAccountId(acc.metaAccountId || acc.accountId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    list.push(enrichAccount({ ...acc, assignmentSource: "existing" }, metas));
  }
  for (const a of assignments) {
    const id = normalizeAccountId(a.metaAccountId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const meta = metas.get(id);
    list.push(enrichAccount({
      _id: `assignment:${a._id}`,
      uid: a.uid,
      name: a.accountName || meta?.name || `Ad Account ${id}`,
      metaAccountId: a.metaAccountId,
      accountId: a.metaAccountId,
      currency: meta?.currency,
      metaStatus: meta?.accountStatus,
      metamodel: null,
      assignmentSource: "advertising",
      assignedAt: a.assignedAt,
      syncStatus: null,
    }, metas));
  }
  return list;
}

export async function assertCustomerAccount(uid, rawAccountId) {
  const id = normalizeAccountId(rawAccountId);
  if (!id) return { ok: false, status: 400, message: "A valid ad account is required." };
  const accounts = await getCustomerAccounts(uid);
  const account = accounts.find((a) => normalizeAccountId(a.metaAccountId) === id);
  if (!account) return { ok: false, status: 403, message: "This ad account is not assigned to your account." };
  return { ok: true, account };
}

/** Staff may reach any account known to the system. */
export async function getAdminAccounts() {
  return memoizedAccounts("staff", buildAdminAccounts);
}

async function buildAdminAccounts() {
  const [local, metas] = await Promise.all([readAllAdAccounts(), buildMetaMap()]);
  const seen = new Set();
  const out = [];
  for (const acc of local) {
    const id = normalizeAccountId(acc.metaAccountId || acc.accountId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(enrichAccount({ ...acc, assignmentSource: "existing" }, metas));
  }
  // Accounts fetched from Meta but not yet present locally are still visible
  // to staff (read-only from the cached Meta collection).
  for (const [key, meta] of metas) {
    if (seen.has(key) || !/^\d+$/.test(String(key))) continue;
    seen.add(key);
    out.push(enrichAccount({
      _id: `meta:${key}`,
      name: meta.name,
      metaAccountId: meta.metaAccountId,
      accountId: meta.metaAccountId,
      currency: meta.currency,
      metaStatus: meta.accountStatus,
      assignmentSource: "meta-cache",
    }, metas));
  }
  return out;
}

/* ------------------- Insight helpers ----------------------------------- */

function extractResults(rows) {
  let results = 0;
  let value = 0;
  for (const row of rows) {
    for (const a of Array.isArray(row.actions) ? row.actions : []) {
      if (PURCHASE_TYPES.has(String(a.action_type))) results += num(a.value);
    }
    for (const a of Array.isArray(row.action_values) ? row.action_values : []) {
      if (PURCHASE_TYPES.has(String(a.action_type))) value += num(a.value);
    }
    if (!value && Array.isArray(row.purchase_roas)) {
      value += num(row.purchase_roas[0]?.value) * num(row.spend);
    }
  }
  return { results: Math.round(results), value: money(value) };
}

function reduceInsights(rows) {
  const spend = num(rows.reduce((s, r) => s + num(r.spend), 0));
  const impressions = num(rows.reduce((s, r) => s + num(r.impressions), 0));
  const clicks = num(rows.reduce((s, r) => s + num(r.clicks), 0));
  const reach = num(rows.reduce((s, r) => s + num(r.reach), 0));
  const { results, value } = extractResults(rows);
  return {
    spend: money(spend),
    impressions,
    clicks,
    reach,
    results,
    ctr: impressions > 0 ? money((clicks / impressions) * 100) : 0,
    cpc: clicks > 0 ? money(spend / clicks) : 0,
    cpm: impressions > 0 ? money((spend / impressions) * 1000) : 0,
    cpr: results > 0 ? money(spend / results) : 0,
    roas: spend > 0 ? money(value / spend) : 0,
    purchaseValue: value,
  };
}

const EMPTY_SUMMARY = reduceInsights([]);

async function cachedInsights(account, range, extra = {}) {
  // `refresh` is a transport concern, not data: including it in the key
  // created a parallel cache entry that never expired the original one.
  const { refresh, ...dataOptions } = extra;
  const key = `insights:${normalizeAccountId(account.metaAccountId)}:${range.since}:${range.until}:${JSON.stringify(dataOptions)}`;
  return getCachedOrFetch(key, async () => {
    const rows = await getInsights({
      accountId: account.metaAccountId,
      level: dataOptions.level || "account",
      objectId: dataOptions.objectId || null,
      fields: [dataOptions.fields || "spend,impressions,clicks,reach,ctr,cpc,cpm", dataOptions.results ? "actions,action_values,purchase_roas" : ""].filter(Boolean).join(","),
      timeRange: range,
      // getInsights derives a hard cap from the range/level (1 page for a
      // 30-day daily series) instead of always walking 5 pages.
    });
    return { rows, summary: reduceInsights(rows) };
  }, { refresh: Boolean(refresh) });
}

async function getCachedBreakdowns(account, range, refresh) {
  const accountId = normalizeAccountId(account.metaAccountId);
  const [placement, age, gender, device] = await Promise.all([
    getCachedOrFetch(`breakdown:placement:${accountId}:${range.since}:${range.until}`, () => getBreakdown({ accountId: account.metaAccountId, type: "placement", timeRange: range }), { refresh }).catch(() => null),
    getCachedOrFetch(`breakdown:age:${accountId}:${range.since}:${range.until}`, () => getBreakdown({ accountId: account.metaAccountId, type: "age", timeRange: range }), { refresh }).catch(() => null),
    getCachedOrFetch(`breakdown:gender:${accountId}:${range.since}:${range.until}`, () => getBreakdown({ accountId: account.metaAccountId, type: "gender", timeRange: range }), { refresh }).catch(() => null),
    getCachedOrFetch(`breakdown:device:${accountId}:${range.since}:${range.until}`, () => getBreakdown({ accountId: account.metaAccountId, type: "device", timeRange: range }), { refresh }).catch(() => null),
  ]);
  const decorate = (res) => {
    const rows = res?.data || [];
    const total = rows.reduce((sum, row) => sum + num(row.spend), 0);
    return rows.map((row) => ({ ...row, pct: total > 0 ? money((num(row.spend) / total) * 100) : 0 }));
  };
  return {
    whereItRan: decorate(placement),
    age: decorate(age),
    gender: decorate(gender),
    device: decorate(device),
  };
}

/* ------------------- Customer overview --------------------------------- */

async function loadCustomerOverviewBase(uid) {
  const [accounts, requests, requestList, topUps, syncLog] = await Promise.all([
    getCustomerAccounts(uid),
    countCustomerRequests(uid),
    readCustomerRequestSummaries(uid, 8),
    readCustomerTopUps(uid, 5),
    getLastSuccessfulSync("meta"),
  ]);
  return { accounts, requests, requestList, topUps, syncLog };
}

function getCustomerOverviewBase(uid, refresh = false) {
  return refresh || !uid
    ? loadCustomerOverviewBase(uid)
    : memoized(`customerOverview:base:${String(uid)}`, viewMemo, () => loadCustomerOverviewBase(uid));
}

function buildCustomerOverviewPayload({ range, base, spendAvailable, totalSpend, accountSpends, platformRows, lastRefreshedAt = null }) {
  const { accounts, requests, requestList, topUps, syncLog } = base;
  const creditSupported = accounts.filter((a) => a.prepaidBalanceStatus === "available" && a.prepaidBalance != null);
  const credit = creditSupported.length ? money(creditSupported.reduce((s, a) => s + num(a.prepaidBalance), 0)) : null;

  const supportedPlatforms = ["facebook", "instagram", "audience_network", "messenger"].map((key) => {
    const row = (platformRows || []).find((p) => String(p.key).toLowerCase() === key);
    return { key, connected: Boolean(row), spend: row?.spend || 0, pct: row?.pct || 0 };
  });

  const needsAttention = accounts.filter((a) => a.health === "at-risk" || a.health === "warning" || String(a.syncStatus).toLowerCase() === "error");
  const health = accounts.reduce((acc, a) => {
    acc[a.health === "healthy" ? "healthy" : a.health === "at-risk" ? "atRisk" : "warning"]++;
    return acc;
  }, { healthy: 0, warning: 0, atRisk: 0 });

  const accountRows = accounts.map((a) => {
    const id = normalizeAccountId(a.metaAccountId);
    const sp = id && accountSpends?.has(id) ? accountSpends.get(id) : null;
    return {
      id: a.id,
      metaAccountId: a.metaAccountId,
      name: a.name,
      status: a.statusLabel,
      health: a.health,
      currency: a.currency,
      spend: spendAvailable ? money(num(sp)) : null,
      balance: a.balance,
      credit: a.prepaidBalanceStatus === "available" ? a.prepaidBalance : null,
      creditStatus: a.prepaidBalanceStatus,
      disableReason: a.disableReason,
      syncStatus: a.syncStatus,
      assignmentSource: a.assignmentSource,
    };
  });

  return {
    success: true,
    range,
    source: spendAvailable ? "live-or-cache" : "unavailable",
    metaAvailable: spendAvailable || accounts.length === 0,
    summary: {
      adAccounts: accounts.length,
      activeAccounts: accounts.filter((a) => a.accountStatus === 1 || String(a.statusLabel).toLowerCase() === "active").length,
      spend: spendAvailable ? money(totalSpend) : null,
      credit,
      creditSupported: creditSupported.length,
      pendingRequests: num(requests.pending),
      needsAttention: needsAttention.length,
    },
    needsAttention: needsAttention.map((a) => ({
      id: a.id,
      metaAccountId: a.metaAccountId,
      name: a.name,
      reason: a.disableReason || (String(a.syncStatus).toLowerCase() === "error" ? a.syncError || "Last sync failed" : a.statusLabel),
      health: a.health,
    })),
    platforms: supportedPlatforms,
    accounts: accountRows,
    recentTopUps: topUps.map((log) => ({
      id: String(log._id),
      amount: num(log.amount),
      account: log.metadata?.accountName || log.metadata?.accountIdentifier || log.description || "Ad account",
      status: log.status || "completed",
      date: log.createdAt,
    })),
    requests: requestList.map((r) => ({
      id: String(r._id),
      type: String(r.platform || "ad_account"),
      name: r.adAccountName || null,
      status: r.status || "pending",
      date: r.createdAt,
    })),
    requestCounts: requests,
    accountHealth: health,
    lastSyncAt: syncLog?.completedAt || syncLog?.createdAt || lastRefreshedAt || null,
  };
}

async function computeCustomerOverview(uid, rangeInput = {}, preloadedLedger = undefined) {
  const range = resolveDateRange(rangeInput);
  const base = await getCustomerOverviewBase(uid, Boolean(rangeInput.refresh));
  const { accounts } = base;

  if (!rangeInput.refresh) {
    const ledger = preloadedLedger !== undefined ? preloadedLedger : await getDailyLedger();
    if (canServeLedgerForRange(ledger, range)) {
      const agg = aggregateLedgerForAccounts(ledger, accounts, range);
      if (!agg.missingIds.length) {
        return buildCustomerOverviewPayload({
          range,
          base,
          spendAvailable: true,
          totalSpend: agg.totalSpend,
          accountSpends: agg.accountSpends,
          platformRows: agg.platforms,
          lastRefreshedAt: ledger.recentRefreshedAt || null,
        });
      }
      // Only batch-fetch any brand-new customer accounts absent from the ledger.
      const missingSet = new Set(agg.missingIds);
      const missingAccounts = accounts.filter((a) => missingSet.has(normalizeAccountId(a.metaAccountId)));
      const extra = await fetchRangeDirectBatch(missingAccounts, range, { includeCampaigns: false });
      const mergedSpends = new Map(agg.accountSpends);
      for (const [id, sp] of extra.accountSpends.entries()) mergedSpends.set(id, sp);
      const mergedTotal = money(agg.totalSpend + extra.totalSpend);
      const platMap = new Map(agg.platforms.map((p) => [p.key, p.spend]));
      for (const p of extra.platforms) platMap.set(p.key, (platMap.get(p.key) || 0) + p.spend);
      const mergedPlatforms = [...platMap.entries()].map(([key, spend]) => ({
        key,
        spend: money(spend),
        pct: mergedTotal > 0 ? money((spend / mergedTotal) * 100) : 0,
      })).sort((a, b) => b.spend - a.spend);
      return buildCustomerOverviewPayload({
        range,
        base,
        spendAvailable: true,
        totalSpend: mergedTotal,
        accountSpends: mergedSpends,
        platformRows: mergedPlatforms,
        lastRefreshedAt: ledger.recentRefreshedAt || null,
      });
    }
  }

  // Batched live Meta call for this customer's accounts (single round trip for <=50 accounts).
  const batch = await fetchRangeDirectBatch(accounts, range, { includeCampaigns: false });
  return buildCustomerOverviewPayload({
    range,
    base,
    spendAvailable: batch.spendAvailable,
    totalSpend: batch.totalSpend,
    accountSpends: batch.accountSpends,
    platformRows: batch.platforms,
    lastRefreshedAt: new Date().toISOString(),
  });
}

export async function getCustomerOverview(uid, rangeInput = {}) {
  if (!uid) return computeCustomerOverview(uid, rangeInput);
  const range = resolveDateRange(rangeInput);
  const key = `overview:customer:${String(uid)}:${JSON.stringify(range)}`;

  if (!rangeInput.refresh) {
    const ledger = await getDailyLedger();
    if (canServeLedgerForRange(ledger, range)) {
      return computeCustomerOverview(uid, { ...rangeInput, refresh: false }, ledger);
    }
    const hit = await getCachedEntry(key).catch(() => null);
    if (hit?.payload && hit.expiresAt && new Date(hit.expiresAt).getTime() > Date.now()) {
      return hit.payload;
    }
  }

  const cached = await getCachedOrFetch(
    key,
    () => computeCustomerOverview(uid, rangeInput),
    { refresh: Boolean(rangeInput.refresh) }
  );
  return cached.data;
}

/**
 * Fast first paint / SWR for customer advertising overview:
 * - Serves daily ledger or fresh/stale cached data (up to 24h) instantly.
 * - Falls back to local DB summary (`partial: true`) only on a 100% cold cache.
 */
export async function getCustomerOverviewSummary(uid, rangeInput = {}) {
  const range = resolveDateRange(rangeInput);
  if (!uid) return { data: await computeCustomerOverview(uid, rangeInput), stale: false };
  const key = `overview:customer:${String(uid)}:${JSON.stringify(range)}`;

  if (rangeInput.refresh) {
    return { data: await getCustomerOverview(uid, rangeInput), stale: false };
  }

  const ledger = await getDailyLedger();
  if (canServeLedgerForRange(ledger, range)) {
    const data = await computeCustomerOverview(uid, { ...rangeInput, refresh: false }, ledger);
    const stale = isLedgerStale(ledger) || range.until > ledger.coveredUntil;
    return { data, stale };
  }

  const cached = await getCachedEntry(key).catch(() => null);
  const expiresAt = new Date(cached?.expiresAt || 0).getTime();
  if (cached?.payload && Date.now() <= expiresAt + OVERVIEW_STALE_MAX_AGE_MS) {
    return { data: cached.payload, stale: expiresAt <= Date.now() };
  }

  // Cold cache: render all local DB sections immediately while fullQ loads Meta.
  const base = await getCustomerOverviewBase(uid, false);
  const payload = buildCustomerOverviewPayload({
    range,
    base,
    spendAvailable: false,
    totalSpend: null,
    accountSpends: null,
    platformRows: [],
  });
  return {
    data: { ...payload, partial: true, metaAvailable: true },
    stale: false,
  };
}

export async function refreshCustomerOverviewInBackground(uid, rangeInput = {}) {
  if (!uid) return null;
  const range = resolveDateRange(rangeInput);
  const accounts = await getCustomerAccounts(uid);
  const ledger = await getDailyLedger();
  if (ledger && accounts.length) {
    await refreshRecentLedger(accounts, {
      accountIds: accounts.map((a) => a.metaAccountId).filter(Boolean),
      includeCampaigns: false,
    }).catch(() => null);
  }
  const key = `overview:customer:${String(uid)}:${JSON.stringify(range)}`;
  const data = await computeCustomerOverview(uid, { ...rangeInput, refresh: true });
  await setCachedEntry(key, data, getCacheTtlMs()).catch(() => null);
  return data;
}

/* ------------------- Campaign management ------------------------------- */

export async function getCampaignView({ uid, staff = false, accountId, rangeInput = {}, type = "campaigns", status = "all", search = "", refresh = false, page = 1, limit = DEFAULT_PAGE_SIZE, after = "" }) {
  const range = resolveDateRange(rangeInput);
  const accountCheck = await resolveViewAccount({ uid, staff, accountId });
  if (!accountCheck.ok) return accountCheck;
  const account = accountCheck.account;

  // One cursor page at a time: the table renders 12 rows, so fetching 1,000
  // campaigns to show 12 was the single largest source of wasted work.
  const edge = ["campaigns", "adsets", "ads"].includes(type) ? type : "campaigns";
  const safeLimit = Math.min(Math.max(Number(limit) || DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
  const safePage = Math.max(1, Number(page) || 1);
  const cursor = String(after || "");
  const accountKey = normalizeAccountId(account.metaAccountId);

  const [listResult, accountInsight, liveAccount, adInsight] = await Promise.all([
    getCachedOrFetch(
      `${edge}:${accountKey}:${status}:${search}:${range.since}:${range.until}:p${cursor || safePage}:${safeLimit}`,
      () => getListPage(account.metaAccountId, edge, { status, search, limit: safeLimit, after: cursor }),
      { refresh }
    ).catch(() => null),
    cachedInsights(account, range, { level: "campaign", fields: "campaign_id,campaign_name,spend,impressions,clicks,reach,ctr,cpc,cpm", results: true, refresh }).catch(() => null),
    getCachedOrFetch(
      `account:${accountKey}`,
      () => getAdAccount(account.metaAccountId),
      { refresh }
    ).then((result) => result.data).catch(() => null),
    edge === "ads"
      ? cachedInsights(account, range, {
        level: "ad",
        fields: "ad_id,ad_name,spend,impressions,clicks,reach,ctr,cpc,cpm",
        results: true,
        refresh,
      }).catch(() => null)
      : null,
  ]);

  const items = listResult?.data?.rows || [];
  const insightRows = accountInsight?.data?.rows || [];
  const rowInsightRows = edge === "ads" ? adInsight?.data?.rows || [] : insightRows;
  const byCampaign = new Map();
  for (const row of rowInsightRows) {
    const key = String(edge === "ads" ? row.ad_id : row.campaign_id || row.adset_id || row.ad_id || "");
    if (!key) continue;
    const prev = byCampaign.get(key) || [];
    prev.push(row);
    byCampaign.set(key, prev);
  }

  const rows = items.map((item) => {
    const insightMatches = byCampaign.get(String(item.id)) || [];
    const stats = reduceInsights(insightMatches);
    const hasAdStats = edge !== "ads" || insightMatches.length > 0;
    const budget = item.dailyBudget != null ? item.dailyBudget : item.lifetimeBudget;
    const creative = item.creative || {};
    return {
      id: item.id,
      name: item.name,
      status: item.status || item.effectiveStatus || "UNKNOWN",
      effectiveStatus: item.effectiveStatus || item.status,
      objective: item.objective || null,
      createdTime: item.createdTime || item.created_time || null,
      delivery: item.deliveryInfo?.status || item.effectiveStatus || item.status || "UNKNOWN",
      results: hasAdStats ? stats.results : null,
      costPerResult: hasAdStats ? stats.cpr : null,
      budget: budget != null ? money(budget) : null,
      budgetType: item.dailyBudget != null ? "daily" : item.lifetimeBudget != null ? "lifetime" : null,
      amountSpent: hasAdStats ? stats.spend : null,
      reach: hasAdStats ? stats.reach : null,
      impressions: hasAdStats ? stats.impressions : null,
      clicks: hasAdStats ? stats.clicks : null,
      ctr: hasAdStats ? stats.ctr : null,
      roas: hasAdStats && stats.spend > 0 ? stats.roas : null,
      thumbnailUrl: creative.thumbnail_url || creative.image_url || null,
    };
  });

  const aggregated = reduceInsights(insightRows);
  const creditLeft = liveAccount?.spendCap != null && liveAccount?.amountSpent != null
    ? money(liveAccount.spendCap - liveAccount.amountSpent)
    : (account.spendCap != null && account.amountSpent != null ? money(account.spendCap - account.amountSpent) : null);
  // Meta's summary.total_count gives the exact total without fetching the
  // whole edge. Fall back to the number of loaded rows if a version omits it.
  const total = Number.isFinite(Number(listResult?.data?.total))
    ? Number(listResult.data.total)
    : (listResult ? rows.length : 0);

  return {
    ok: true,
    success: true,
    account: {
      metaAccountId: account.metaAccountId,
      name: account.name,
      status: account.statusLabel,
      accountStatus: account.accountStatus,
      currency: account.currency,
      paymentStatus: liveAccount?.prepaidBalanceStatus || account.prepaidBalanceStatus || "unavailable",
      creditLeft,
    },
    range,
    source: listResult?.source || "unavailable",
    metaAvailable: Boolean(listResult),
    summary: {
      totalCampaigns: total,
      totalSpend: aggregated.spend,
      impressions: aggregated.impressions,
      ctr: aggregated.ctr,
      roas: aggregated.roas,
      creditLeft,
    },
    campaigns: rows,
    pagination: {
      page: safePage,
      limit: safeLimit,
      nextCursor: listResult?.data?.nextCursor || null,
      hasMore: Boolean(listResult?.data?.hasMore),
      total,
    },
    error: listResult ? null : "Meta data is currently unavailable. No cached campaign data is available.",
  };
}

function attachCreativeProxySignatures(preview, scope) {
  if (!preview?.creative) return preview;
  const media = Array.isArray(preview.creative.media)
    ? preview.creative.media.map((item) => ({
        ...item,
        proxySrcParams: item?.src ? signVideoProxyUrl(item.src, { scope }) : null,
        proxyPosterParams: item?.poster ? signVideoProxyUrl(item.poster, { scope }) : null,
      }))
    : [];
  return {
    ...preview,
    creative: {
      ...preview.creative,
      media,
    },
  };
}

export async function getAdCreativeView({ uid, staff = false, accountId, adId }) {
  const accountCheck = await resolveViewAccount({ uid, staff, accountId });
  if (!accountCheck.ok) return accountCheck;
  if (!/^\d+$/.test(String(adId || ""))) {
    return { ok: false, status: 400, message: "A valid ad is required." };
  }

  const account = accountCheck.account;
  const accountKey = normalizeAccountId(account.metaAccountId);
  const cached = await getCachedOrFetch(
    `creative:${accountKey}:${String(adId)}`,
    async () => {
      const data = await getAdPreviewData(account.metaAccountId, adId);
      return toCreativePreview(data);
    }
  );

  return {
    ok: true,
    success: true,
    account: {
      metaAccountId: account.metaAccountId,
      currency: account.currency || "USD",
    },
    preview: attachCreativeProxySignatures(cached.data, staff ? "admin" : "customer"),
    source: cached.source,
    fetchedAt: cached.fetchedAt,
  };
}

export async function findAdminAccount(accountId) {
  const id = normalizeAccountId(accountId);
  if (!id) return { ok: false, status: 400, message: "A valid ad account is required." };
  const accounts = await getAdminAccounts();
  const account = accounts.find((a) => normalizeAccountId(a.metaAccountId) === id);
  if (!account) return { ok: false, status: 404, message: "Ad account not found." };
  return { ok: true, account };
}

/**
 * Resolve the account for a page request. An omitted accountId means "the
 * first account the caller may access" — this lets the campaigns/performance
 * pages start their main request in parallel with the account selector instead
 * of waiting for it (the previous accounts→data waterfall). Explicit account
 * ids are still validated against the caller's accessible accounts.
 */
async function resolveViewAccount({ uid, staff, accountId }) {
  if (accountId) return staff ? findAdminAccount(accountId) : assertCustomerAccount(uid, accountId);
  const accounts = staff ? await getAdminAccounts() : await getCustomerAccounts(uid);
  if (!accounts.length) return { ok: false, status: 404, message: "No ad account is available for this view." };
  return { ok: true, account: accounts[0] };
}

/* ------------------- Performance analytics ----------------------------- */

function groupSeries(rows, metric, groupBy) {
  const buckets = new Map();
  for (const row of rows) {
    const date = String(row.date_start || "");
    if (!date) continue;
    const d = new Date(`${date}T00:00:00Z`);
    let key = date;
    if (groupBy === "weekly") {
      const day = d.getUTCDay();
      const monday = addDays(d, day === 0 ? -6 : 1 - day);
      key = isoDate(monday);
    } else if (groupBy === "monthly") {
      key = date.slice(0, 7) + "-01";
    } else if (groupBy === "quarterly") {
      key = `${d.getUTCFullYear()}-${String(Math.floor(d.getUTCMonth() / 3) * 3 + 1).padStart(2, "0")}-01`;
    } else if (groupBy === "yearly") {
      key = `${d.getUTCFullYear()}-01-01`;
    }
    const prev = buckets.get(key) || { date: key, spend: 0, results: 0, reach: 0, clicks: 0, impressions: 0 };
    prev.spend += num(row.spend);
    prev.reach += num(row.reach);
    prev.clicks += num(row.clicks);
    prev.impressions += num(row.impressions);
    prev.results += extractResults([row]).results;
    buckets.set(key, prev);
  }
  return [...buckets.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => ({ ...b, spend: money(b.spend), value: money(num(b[metric] || 0)) }));
}

export async function getPerformanceView({ uid, staff = false, accountId, rangeInput = {}, metric = "spend", groupBy = "daily", refresh = false, breakdown = true }) {
  const range = resolveDateRange(rangeInput);
  const accountCheck = await resolveViewAccount({ uid, staff, accountId });
  if (!accountCheck.ok) return accountCheck;
  const account = accountCheck.account;
  const prev = previousRange(range);

  const [summaryRes, seriesRes, previousRes, breakdowns] = await Promise.all([
    cachedInsights(account, range, { results: true, refresh }).catch(() => null),
    getCachedOrFetch(
      `series:${normalizeAccountId(account.metaAccountId)}:${range.since}:${range.until}`,
      () => getInsights({
        accountId: account.metaAccountId,
        fields: "spend,impressions,clicks,reach,actions,action_values",
        timeRange: range,
        timeIncrement: 1,
        maxPages: 8,
      }),
      { refresh }
    ).catch(() => null),
    cachedInsights(account, prev, { results: true, refresh }).catch(() => null),
    breakdown ? getCachedBreakdowns(account, range, refresh) : null,
  ]);

  const summary = summaryRes?.data?.summary || EMPTY_SUMMARY;
  const previous = previousRes?.data?.summary || null;
  const series = groupSeries(seriesRes?.data || [], metric, groupBy);

  return {
    success: true,
    ok: true,
    account: { metaAccountId: account.metaAccountId, name: account.name, currency: account.currency },
    range,
    previousRange: prev,
    source: summaryRes?.source || "unavailable",
    metaAvailable: Boolean(summaryRes || seriesRes),
    summary,
    comparison: previous ? {
      spend: previous.spend,
      results: previous.results,
      reach: previous.reach,
      ctr: previous.ctr,
      cpm: previous.cpm,
    } : null,
    series: { metric, groupBy, points: series },
    breakdowns: breakdowns || { whereItRan: [], age: [], gender: [], device: [] },
    error: summaryRes || seriesRes ? null : "Meta performance data is currently unavailable.",
  };
}

export async function getPerformanceBreakdowns({ uid, staff = false, accountId, rangeInput = {}, refresh = false }) {
  const range = resolveDateRange(rangeInput);
  const accountCheck = await resolveViewAccount({ uid, staff, accountId });
  if (!accountCheck.ok) return accountCheck;
  const account = accountCheck.account;
  return {
    success: true,
    ok: true,
    account: { metaAccountId: account.metaAccountId, name: account.name, currency: account.currency },
    range,
    breakdowns: await getCachedBreakdowns(account, range, refresh),
  };
}

/* ------------------- Admin overview ------------------------------------ */

async function loadAdminOverviewBase(accountsPromise = getAdminAccounts()) {
  const [accounts, requests, syncLogs, settings] = await Promise.all([
    accountsPromise,
    countAllRequests().catch(() => ({ pending: 0 })),
    getAdvertisingSyncLogs({ limit: 8 }),
    getAdvertisingSettings(),
  ]);
  return { accounts, requests, syncLogs, settings };
}

function getAdminOverviewBase(refresh = false, accountsPromise) {
  return refresh
    ? loadAdminOverviewBase(accountsPromise)
    : memoized("adminOverview:base", viewMemo, () => loadAdminOverviewBase(accountsPromise));
}

function buildAdminOverviewPayload({
  range,
  base,
  totalSpend,
  platforms,
  totalCampaigns,
  campaignAccountsQueried,
  campaignAccountsUnavailable,
  lastRefreshedAt = null,
}) {
  const { accounts, requests, syncLogs, settings } = base;
  const health = accounts.reduce((acc, a) => {
    acc[a.health === "healthy" ? "healthy" : a.health === "at-risk" ? "atRisk" : "warning"]++;
    return acc;
  }, { healthy: 0, warning: 0, atRisk: 0 });

  return {
    success: true,
    range,
    summary: {
      totalAccounts: accounts.length,
      activeAccounts: accounts.filter((a) => a.accountStatus === 1).length,
      totalCampaigns,
      campaignAccountsQueried,
      campaignAccountsUnavailable,
      totalSpend: money(totalSpend),
      pendingRequests: num(requests?.pending),
      needsAttention: accounts.filter((a) => a.health !== "healthy").length,
    },
    platforms,
    health,
    recentActivity: syncLogs.logs.map((l) => ({
      id: String(l._id),
      type: l.type,
      scope: l.scope,
      status: l.status,
      metaAccountId: l.metaAccountId,
      recordsFetched: l.recordsFetched,
      createdAt: l.createdAt,
    })),
    lastSyncAt: syncLogs.logs.find((l) => l.status === "success")?.completedAt || lastRefreshedAt || null,
    defaultRange: settings?.defaultRange || range.key,
  };
}

async function computeAdminOverviewFromLedger(ledger, base, range) {
  const agg = aggregateLedgerForAccounts(ledger, base.accounts, range);
  let totalSpend = agg.totalSpend;
  let platforms = agg.platforms;
  let totalCampaigns = agg.totalCampaigns;
  let campaignAccountsQueried = agg.campaignAccountsQueried;
  let campaignAccountsUnavailable = agg.campaignAccountsUnavailable;

  if (agg.missingIds.length > 0 && agg.missingIds.length <= 25) {
    const missingSet = new Set(agg.missingIds);
    const missingAccounts = base.accounts.filter((a) => missingSet.has(normalizeAccountId(a.metaAccountId)));
    const extra = await fetchRangeDirectBatch(missingAccounts, range, { includeCampaigns: true }).catch(() => null);
    if (extra) {
      totalSpend = money(totalSpend + extra.totalSpend);
      const platMap = new Map(platforms.map((p) => [p.key, p.spend]));
      for (const p of extra.platforms) platMap.set(p.key, (platMap.get(p.key) || 0) + p.spend);
      platforms = [...platMap.entries()].map(([key, spend]) => ({
        key,
        spend: money(spend),
        pct: totalSpend > 0 ? money((spend / totalSpend) * 100) : 0,
      })).sort((a, b) => b.spend - a.spend);
      if (extra.totalCampaigns != null) {
        totalCampaigns = (totalCampaigns || 0) + extra.totalCampaigns;
        campaignAccountsUnavailable = Math.max(0, campaignAccountsUnavailable - extra.campaignAccountsQueried + extra.campaignAccountsUnavailable);
      }
    }
  }

  return buildAdminOverviewPayload({
    range,
    base,
    totalSpend,
    platforms,
    totalCampaigns,
    campaignAccountsQueried,
    campaignAccountsUnavailable,
    lastRefreshedAt: ledger.recentRefreshedAt || null,
  });
}

async function computeAdminOverview(rangeInput = {}) {
  const range = resolveDateRange(rangeInput);
  const base = await getAdminOverviewBase(Boolean(rangeInput.refresh));

  if (!rangeInput.refresh) {
    const ledger = await getDailyLedger();
    if (canServeLedgerForRange(ledger, range)) {
      return computeAdminOverviewFromLedger(ledger, base, range);
    }
  }

  // Batched Meta fetch (50 requests/POST) — used on cold cache, out-of-window
  // custom dates, or explicit Refresh.
  const batch = await fetchRangeDirectBatch(base.accounts, range, { includeCampaigns: true });
  return buildAdminOverviewPayload({
    range,
    base,
    totalSpend: batch.totalSpend,
    platforms: batch.platforms,
    totalCampaigns: batch.totalCampaigns,
    campaignAccountsQueried: batch.campaignAccountsQueried,
    campaignAccountsUnavailable: batch.campaignAccountsUnavailable,
    lastRefreshedAt: new Date().toISOString(),
  });
}

export async function getAdminOverview(rangeInput = {}) {
  const range = resolveDateRange(rangeInput);
  const key = `overview:admin:${JSON.stringify(range)}`;

  if (!rangeInput.refresh) {
    const ledger = await getDailyLedger();
    if (canServeLedgerForRange(ledger, range)) {
      const base = await getAdminOverviewBase(false);
      return computeAdminOverviewFromLedger(ledger, base, range);
    }
    const hit = await getCachedEntry(key).catch(() => null);
    if (hit?.payload && hit.expiresAt && new Date(hit.expiresAt).getTime() > Date.now()) {
      return hit.payload;
    }
  }

  const cached = await getCachedOrFetch(
    key,
    () => computeAdminOverview(rangeInput),
    { refresh: Boolean(rangeInput.refresh) }
  );
  return cached.data;
}

/** Return a cached or ledger-backed full snapshot immediately; otherwise provide a fast local first paint. */
export async function getAdminOverviewSummary(rangeInput = {}) {
  const range = resolveDateRange(rangeInput);
  const key = `overview:admin:${JSON.stringify(range)}`;

  if (rangeInput.refresh) {
    return { data: await getAdminOverview(rangeInput), stale: false };
  }

  const ledger = await getDailyLedger();
  if (canServeLedgerForRange(ledger, range)) {
    const base = await getAdminOverviewBase(false);
    const data = await computeAdminOverviewFromLedger(ledger, base, range);
    const stale = isLedgerStale(ledger) || range.until > ledger.coveredUntil;
    return { data, stale };
  }

  const cached = await getCachedEntry(key).catch(() => null);
  const expiresAt = new Date(cached?.expiresAt || 0).getTime();
  if (cached?.payload && Date.now() <= expiresAt + OVERVIEW_STALE_MAX_AGE_MS) {
    return { data: cached.payload, stale: expiresAt <= Date.now() };
  }

  // Cold cache (no ledger yet): serve local counts immediately while fullQ loads Meta via batch.
  const { accounts, requests, syncLogs, settings } = await getAdminOverviewBase();
  const health = accounts.reduce((acc, a) => {
    acc[a.health === "healthy" ? "healthy" : a.health === "at-risk" ? "atRisk" : "warning"]++;
    return acc;
  }, { healthy: 0, warning: 0, atRisk: 0 });
  return {
    data: {
      success: true,
      range,
      partial: true,
      summary: {
        totalAccounts: accounts.length,
        activeAccounts: accounts.filter((a) => a.accountStatus === 1).length,
        totalCampaigns: null,
        campaignAccountsQueried: 0,
        campaignAccountsUnavailable: 0,
        totalSpend: null,
        pendingRequests: num(requests?.pending),
        needsAttention: accounts.filter((a) => a.health !== "healthy").length,
      },
      health,
      recentActivity: syncLogs.logs.map((l) => ({
        id: String(l._id), type: l.type, scope: l.scope, status: l.status,
        metaAccountId: l.metaAccountId, recordsFetched: l.recordsFetched, createdAt: l.createdAt,
      })),
      lastSyncAt: syncLogs.logs.find((l) => l.status === "success")?.completedAt || null,
      defaultRange: settings?.defaultRange || range.key,
    },
    stale: false,
  };
}

export async function refreshAdminOverviewInBackground(rangeInput = {}) {
  const range = resolveDateRange(rangeInput);
  const ledger = await getDailyLedger();
  if (ledger && canServeLedgerForRange(ledger, range)) {
    const accounts = await getAdminAccounts();
    await refreshRecentLedger(accounts);
    await deleteCachedEntries("overview:admin:").catch(() => null);
    return null;
  }
  return getAdminOverview({ ...rangeInput, refresh: true });
}

export async function warmAdminOverviewLedger({ incrementalOnly = false } = {}) {
  return warmAdvertisingOverviewLedger(getAdminAccounts, { incrementalOnly });
}

export async function hasDailyOverviewLedger() {
  const ledger = await getDailyLedger();
  return Boolean(ledger?.accounts);
}

/* ------------------- Integration status -------------------------------- */

export async function getIntegrationStatus() {
  const [credentials, connection, lastSync] = await Promise.all([
    getCredentialStatus(),
    testMetaConnection(),
    getLastSuccessfulSync("meta"),
  ]);
  let accessibleAccounts = [];
  if (connection.connected) {
    const cached = await getCachedOrFetch("integration:accessible-accounts", () => getAccessibleAdAccounts()).catch(() => null);
    accessibleAccounts = cached?.data || [];
  }
  return {
    success: true,
    credentials,
    connection,
    lastSuccessfulSync: lastSync?.completedAt || lastSync?.createdAt || null,
    accessibleAccounts: accessibleAccounts.map((a) => ({
      metaAccountId: a.metaAccountId,
      name: a.name,
      status: a.statusLabel,
      health: a.health,
      currency: a.currency,
    })),
    requiredPermissions: [
      "ads_management", "ads_read", "business_management", "read_insights",
    ],
    grantedPermissions: connection.grantedPermissions || [],
  };
}

/* ------------------- Settings ------------------------------------------ */

export async function getAdvertisingConfig() {
  const doc = await getAdvertisingSettings();
  return {
    apiVersion: doc?.apiVersion || process.env.META_API_VERSION || DEFAULT_META_API_VERSION,
    defaultRange: doc?.defaultRange || "last_30d",
    cacheTtlMinutes: num(doc?.cacheTtlMinutes || (process.env.META_CACHE_TTL_MS ? num(process.env.META_CACHE_TTL_MS) / 60000 : 5)),
    refreshOnMount: doc?.refreshOnMount !== false,
    maxRequestsPerMinute: num(doc?.maxRequestsPerMinute || 60),
    errorNotifications: doc?.errorNotifications !== false,
    syncFrequency: doc?.syncFrequency || "manual",
    accessNotes: doc?.accessNotes || "",
    updatedAt: doc?.updatedAt || null,
  };
}

export async function updateAdvertisingConfig(patch, actor) {
  const allowed = {};
  const stringFields = ["apiVersion", "defaultRange", "syncFrequency", "accessNotes"];
  const numberFields = ["cacheTtlMinutes", "maxRequestsPerMinute"];
  const boolFields = ["refreshOnMount", "errorNotifications"];
  for (const key of stringFields) if (patch[key] !== undefined) allowed[key] = String(patch[key]).slice(0, 200);
  for (const key of numberFields) if (patch[key] !== undefined) allowed[key] = Math.max(1, Math.min(10080, num(patch[key])));
  for (const key of boolFields) if (patch[key] !== undefined) allowed[key] = Boolean(patch[key]);
  if (allowed.apiVersion && !/^v\d+(\.\d+)?$/.test(allowed.apiVersion)) {
    throw Object.assign(new Error("API version must look like v22.0."), { status: 400 });
  }
  allowed.updatedBy = actor?.uid || null;
  const saved = await saveAdvertisingSettings(allowed);
  invalidateAdvertisingConfigCache();
  return saved;
}

/* ------------------- Assignments view ---------------------------------- */

export async function getAssignmentsView({ q, status = "all", uid } = {}) {
  return memoizedView(
    `assignments:${JSON.stringify({ q: q || "", status, uid: uid || "" })}`,
    () => buildAssignmentsView({ q, status, uid })
  );
}

async function buildAssignmentsView({ q, status = "all", uid } = {}) {
  const [assignments, accounts, customers] = await Promise.all([
    getAdvertisingAssignments(),
    getAdminAccounts(),
    searchCustomers(q, 40),
  ]);
  const customerMap = new Map(customers.map((c) => [String(c.uid), c]));
  const accountMap = new Map(accounts.map((a) => [normalizeAccountId(a.metaAccountId), a]));
  const userIds = assignments.map((a) => String(a.uid));
  if (userIds.length && !customerMap.size) {
    const { findUsersByUids } = await import("./models");
    (await findUsersByUids(userIds)).forEach((u) => customerMap.set(String(u.uid), u));
  }

  const rows = assignments.map((a) => {
    const acc = accountMap.get(normalizeAccountId(a.metaAccountId));
    const customer = customerMap.get(String(a.uid));
    return {
      id: String(a._id),
      uid: String(a.uid),
      customerName: customer?.displayName || customer?.email || a.uid,
      customerEmail: customer?.email || null,
      metaAccountId: a.metaAccountId,
      accountName: acc?.name || a.accountName || a.metaAccountId,
      accountStatus: acc?.statusLabel || null,
      active: Boolean(a.active),
      assignedAt: a.assignedAt,
      unassignedAt: a.unassignedAt,
      assignedByName: a.assignedByName || null,
    };
  }).filter((r) => {
    if (status === "active" && !r.active) return false;
    if (status === "inactive" && r.active) return false;
    if (uid && r.uid !== uid) return false;
    if (q) {
      const needle = String(q).toLowerCase();
      return [r.customerName, r.customerEmail, r.metaAccountId, r.accountName].some((v) => String(v || "").toLowerCase().includes(needle));
    }
    return true;
  });

  return {
    success: true,
    assignments: rows,
    customers: customers.map((c) => ({
      uid: c.uid, displayName: c.displayName || c.email || c.uid, email: c.email, customId: c.customId,
    })),
    accounts: accounts.map((a) => ({
      metaAccountId: a.metaAccountId, name: a.name, status: a.statusLabel, health: a.health,
    })),
  };
}
