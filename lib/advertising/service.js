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
} from "./models";
import { getCachedOrFetch } from "./cache";
import {
  getAccessibleAdAccounts,
  getAdAccount,
  getCampaigns,
  getAdSets,
  getAds,
  getInsights,
  getBreakdown,
  getListPage,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from "./metaClient";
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

export async function getCustomerOverview(uid, rangeInput = {}) {
  if (!uid) return computeCustomerOverview(uid, rangeInput);
  const rangeKey = JSON.stringify(resolveDateRange(rangeInput));
  const cached = await getCachedOrFetch(
    `overview:customer:${String(uid)}:${rangeKey}`,
    () => computeCustomerOverview(uid, rangeInput),
    { refresh: Boolean(rangeInput.refresh) }
  );
  return cached.data;
}

async function computeCustomerOverview(uid, rangeInput = {}) {
  const range = resolveDateRange(rangeInput);
  const [accounts, requests, requestList, topUps, syncLog] = await Promise.all([
    getCustomerAccounts(uid),
    countCustomerRequests(uid),
    readCustomerRequestSummaries(uid, 8),
    readCustomerTopUps(uid, 5),
    getLastSuccessfulSync("meta"),
  ]);
  // Bound concurrent Meta calls: a customer with many accounts previously
  // fired 2N requests at once, each with its own paging loop.
  const [insights, platforms] = await Promise.all([
    boundedMap(accounts, 6, (a) => cachedInsights(a, range, { results: true })),
    boundedMap(accounts, 6, (a) => getCachedOrFetch(
      `platform:${normalizeAccountId(a.metaAccountId)}:${range.since}:${range.until}`,
      () => getBreakdown({ accountId: a.metaAccountId, type: "platform", timeRange: range }),
      { refresh: Boolean(rangeInput.refresh) }
    )),
  ]);

  let totalSpend = 0;
  let spendAvailable = false;
  insights.forEach((res) => {
    if (!res) return;
    spendAvailable = true;
    totalSpend += num(res.data?.summary?.spend);
  });

  const creditSupported = accounts.filter((a) => a.prepaidBalanceStatus === "available" && a.prepaidBalance != null);
  const credit = creditSupported.length ? money(creditSupported.reduce((s, a) => s + num(a.prepaidBalance), 0)) : null;

  const platformMap = new Map();
  platforms.forEach((res) => {
    (res?.data || []).forEach((row) => {
      const key = String(row.key || "unknown");
      const prev = platformMap.get(key) || { key, spend: 0, impressions: 0 };
      prev.spend += num(row.spend);
      prev.impressions += num(row.impressions);
      platformMap.set(key, prev);
    });
  });
  const platformRows = [...platformMap.values()].map((p) => ({
    ...p,
    spend: money(p.spend),
    pct: totalSpend > 0 ? money((p.spend / totalSpend) * 100) : 0,
  })).sort((a, b) => b.spend - a.spend);

  // Only Meta platforms are surfaced; unsupported platforms are never shown
  // as "connected" unless Meta actually returned spend for them.
  const supportedPlatforms = ["facebook", "instagram", "audience_network", "messenger"].map((key) => {
    const row = platformRows.find((p) => String(p.key).toLowerCase() === key);
    return { key, connected: Boolean(row), spend: row?.spend || 0, pct: row?.pct || 0 };
  });

  const needsAttention = accounts.filter((a) => a.health === "at-risk" || a.health === "warning" || String(a.syncStatus).toLowerCase() === "error");
  const health = accounts.reduce((acc, a) => {
    acc[a.health === "healthy" ? "healthy" : a.health === "at-risk" ? "atRisk" : "warning"]++;
    return acc;
  }, { healthy: 0, warning: 0, atRisk: 0 });

  const accountRows = accounts.map((a, i) => ({
    id: a.id,
    metaAccountId: a.metaAccountId,
    name: a.name,
    status: a.statusLabel,
    health: a.health,
    currency: a.currency,
    spend: spendAvailable ? money(num(insights[i]?.data?.summary?.spend)) : null,
    balance: a.balance,
    credit: a.prepaidBalanceStatus === "available" ? a.prepaidBalance : null,
    creditStatus: a.prepaidBalanceStatus,
    disableReason: a.disableReason,
    syncStatus: a.syncStatus,
    assignmentSource: a.assignmentSource,
  }));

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
    lastSyncAt: syncLog?.completedAt || syncLog?.createdAt || null,
  };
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

  const [listResult, accountInsight, liveAccount] = await Promise.all([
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
  ]);

  const items = listResult?.data?.rows || [];
  const insightRows = accountInsight?.data?.rows || [];
  const byCampaign = new Map();
  for (const row of insightRows) {
    const key = String(row.campaign_id || row.adset_id || row.ad_id || "");
    if (!key) continue;
    const prev = byCampaign.get(key) || [];
    prev.push(row);
    byCampaign.set(key, prev);
  }

  const rows = items.map((item) => {
    const stats = reduceInsights(byCampaign.get(String(item.id)) || []);
    const budget = item.dailyBudget != null ? item.dailyBudget : item.lifetimeBudget;
    return {
      id: item.id,
      name: item.name,
      status: item.status || item.effectiveStatus || "UNKNOWN",
      effectiveStatus: item.effectiveStatus || item.status,
      objective: item.objective || null,
      createdTime: item.createdTime || item.created_time || null,
      delivery: item.deliveryInfo?.status || item.effectiveStatus || item.status || "UNKNOWN",
      results: stats.results,
      costPerResult: stats.cpr,
      budget: budget != null ? money(budget) : null,
      budgetType: item.dailyBudget != null ? "daily" : item.lifetimeBudget != null ? "lifetime" : null,
      amountSpent: stats.spend,
      reach: stats.reach,
      impressions: stats.impressions,
      clicks: stats.clicks,
      ctr: stats.ctr,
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

export async function getAdminOverview(rangeInput = {}) {
  const rangeKey = JSON.stringify(resolveDateRange(rangeInput));
  const cached = await getCachedOrFetch(
    `overview:admin:${rangeKey}`,
    () => computeAdminOverview(rangeInput),
    { refresh: Boolean(rangeInput.refresh) }
  );
  return cached.data;
}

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

async function computeAdminOverview(rangeInput = {}) {
  const range = resolveDateRange(rangeInput);
  const accountsPromise = getAdminAccounts();
  const basePromise = getAdminOverviewBase(Boolean(rangeInput.refresh), accountsPromise);
  const insightsPromise = accountsPromise.then((accounts) => boundedMap(accounts, 6, (a) => cachedInsights(a, range, {
    results: true,
    refresh: Boolean(rangeInput.refresh),
  })));
  const platformPromise = accountsPromise.then((accounts) => boundedMap(accounts, 6, (a) => getCachedOrFetch(
    `platform:${normalizeAccountId(a.metaAccountId)}:${range.since}:${range.until}`,
    () => getBreakdown({ accountId: a.metaAccountId, type: "platform", timeRange: range }),
    { refresh: Boolean(rangeInput.refresh) }
  )));
  const campaignPromise = accountsPromise.then((accounts) => boundedMap(accounts, 6, async (a) => {
    // summary.total_count gives the exact campaign count in ONE request.
    // The old code fetched up to 10 full campaign pages just to count them.
    const result = await getCachedOrFetch(
      `campaigncount:${normalizeAccountId(a.metaAccountId)}`,
      () => getListPage(a.metaAccountId, "campaigns", { limit: 1 }),
      { refresh: Boolean(rangeInput.refresh) }
    );
    const total = Number(result.data?.total);
    return Number.isFinite(total) ? total : null;
  }));
  // Keep the Meta fan-out bounded while querying every account for accurate
  // totals. Each campaign request asks Meta for a count and at most one row.
  const [base, insights, platformRes, campaignRes] = await Promise.all([
    basePromise,
    insightsPromise,
    platformPromise,
    campaignPromise,
  ]);
  const { accounts, requests, syncLogs, settings } = base;

  let totalSpend = 0;
  insights.forEach((r) => { totalSpend += num(r?.data?.summary?.spend); });
  // Count only accounts Meta actually answered. A single inaccessible account
  // must not blank out the real counts from every other account.
  const campaignCounts = campaignRes.filter((n) => Number.isFinite(n));
  const totalCampaigns = campaignCounts.length
    ? campaignCounts.reduce((a, b) => a + b, 0)
    : null;
  const campaignAccountsQueried = campaignRes.length;
  const campaignAccountsUnavailable = campaignRes.length - campaignCounts.length;
  const platformMap = new Map();
  platformRes.forEach((res) => (res?.data || []).forEach((row) => {
    const key = String(row.key || "unknown");
    platformMap.set(key, (platformMap.get(key) || 0) + num(row.spend));
  }));
  const platforms = [...platformMap.entries()].map(([key, spend]) => ({
    key,
    spend: money(spend),
    pct: totalSpend > 0 ? money((spend / totalSpend) * 100) : 0,
  })).sort((a, b) => b.spend - a.spend);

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
    lastSyncAt: syncLogs.logs.find((l) => l.status === "success")?.completedAt || null,
    defaultRange: settings?.defaultRange || range.key,
  };
}

/** Return a cached full snapshot when available; otherwise provide a fast first paint. */
export async function getAdminOverviewSummary(rangeInput = {}) {
  const range = resolveDateRange(rangeInput);
  const key = `overview:admin:${JSON.stringify(range)}`;

  if (!rangeInput.refresh) {
    const cached = await getCachedEntry(key);
    const expiresAt = new Date(cached?.expiresAt || 0).getTime();
    const maxStaleAt = expiresAt + getCacheTtlMs();
    if (cached?.payload && Date.now() <= maxStaleAt) {
      return { data: cached.payload, stale: expiresAt <= Date.now() };
    }
  } else {
    return { data: await getAdminOverview(rangeInput), stale: false };
  }

  // There is no accurate local substitute for Meta's range-specific totals on
  // a cold cache. Keep the rest of the page responsive while the full request
  // loads those values.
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
  return saveAdvertisingSettings(allowed);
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
