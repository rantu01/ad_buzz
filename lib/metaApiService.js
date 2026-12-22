import { randomUUID } from "node:crypto";
import { getMetaSettings, createSyncLog } from "./metaSettingsModel";
import { getAllAdAccounts, getAllAdAccountsForSync, updateAdAccount, updateAdAccountsBatch } from "./adAccountModel";
import { emitToChannel } from "./sseManager";
import {
  recordRateUsage,
  recordRateLimitHit,
  getBackoffRemainingMs,
  isRateLimitError,
  isPrepaidFieldsUnsupported,
  markPrepaidFieldsUnsupported,
  recordMetaApiTelemetry,
} from "./metaSyncState";
import { stripAccessTokenFromUrl } from "./syncMath";
import { consumeMetaRateBudget } from "./advertising/configCache";
import { parsePrepaidBalance } from "./prepaid";
import { fetchWithTimeout } from "./httpUtil";
import clientPromise from "./mongodb";
import { dollarsToMetaAccountSpendCap } from "./accountMath";

// Re-exported so existing import sites (`./metaApiService`) keep working;
// tests import it from `./prepaid` directly.
export { parsePrepaidBalance };

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

const GRAPH_API_BASE = "https://graph.facebook.com/v22.0";

const SYNC_LOCK_NAME = "meta_sync";
const SYNC_LOCK_TTL_SECONDS = 300;
const SYNC_COOLDOWN_MS = 5 * 60 * 1000;

function addMetric(metrics, key, amount) {
  if (metrics && Number.isFinite(amount)) metrics[key] = (metrics[key] || 0) + amount;
}

function getMetaRetryCount() {
  const raw = Number(process.env.META_FETCH_RETRIES);
  return Number.isInteger(raw) && raw >= 0 ? Math.min(raw, 3) : 2;
}

function retryAfterMs(response) {
  const value = response?.headers?.get?.("retry-after");
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestMetaJson(url, { token, endpoint, metaAccountId, metrics } = {}) {
  const maxRetries = getMetaRetryCount();
  for (let attempt = 0; ; attempt++) {
    const backoffMs = await getBackoffRemainingMs();
    if (backoffMs > 0) {
      throw Object.assign(
        new Error(`Meta API backoff active. Retry in ${Math.ceil(backoffMs / 1000)}s.`),
        { code: "META_BACKOFF", retryAfterMs: backoffMs }
      );
    }

    const budget = await consumeMetaRateBudget();
    if (!budget.allowed) {
      throw Object.assign(
        new Error(`Local Meta API limit (${budget.limit}/min) reached. Retry in ${Math.ceil(budget.retryAfterMs / 1000)}s.`),
        { code: "META_BACKOFF", retryAfterMs: budget.retryAfterMs }
      );
    }

    const requestStartedAt = Date.now();
    let response;
    let data;
    try {
      response = await fetchWithTimeout(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const responseTimeMs = Date.now() - requestStartedAt;
      const usageStartedAt = Date.now();
      await recordRateUsage(response.headers).catch(() => 0);
      addMetric(metrics, "rateUsageWriteMs", Date.now() - usageStartedAt);
      const bodyParseStartedAt = Date.now();
      data = await response.json();
      addMetric(metrics, "metaApiResponseMs", responseTimeMs + Date.now() - bodyParseStartedAt);
      addMetric(metrics, "responseJsonParseMs", Date.now() - bodyParseStartedAt);
    } catch (error) {
      const retryable = !response || response.status === 429 || response.status >= 500 || response.ok;
      recordMetaApiTelemetry({
        endpoint: endpoint || "meta_graph",
        metaAccountId,
        ok: false,
        rateLimited: response?.status === 429,
      });
      if (attempt < maxRetries && retryable) {
        addMetric(metrics, "retryCount", 1);
        await sleep(Math.min(500 * (2 ** attempt), 4000) + Math.floor(Math.random() * 250));
        continue;
      }
      error.retryable = retryable;
      if (response?.status) error.httpStatus = response.status;
      throw error;
    }

    const rateLimited = response.status === 429 ||
      Boolean(data?.error && isRateLimitError({
        ...data.error,
        message: data.error.message,
        httpStatus: response.status,
      }));
    const transientGraphError = Number(data?.error?.code) === 2;
    const transientHttpError = response.status >= 500;
    const endpointName = endpoint || "meta_graph";
    recordMetaApiTelemetry({
      endpoint: endpointName,
      metaAccountId,
      ok: response.ok && !data?.error,
      rateLimited,
    });

    if (rateLimited || transientGraphError || transientHttpError) {
      const serverRetryAfter = retryAfterMs(response);
      if (attempt < maxRetries && (!rateLimited || serverRetryAfter <= 5000)) {
        addMetric(metrics, "retryCount", 1);
        const delay = rateLimited
          ? Math.max(serverRetryAfter, 500)
          : Math.min(500 * (2 ** attempt), 4000) + Math.floor(Math.random() * 250);
        await sleep(delay);
        continue;
      }

      if (rateLimited) {
        await recordRateLimitHit(undefined, serverRetryAfter || undefined);
        throw Object.assign(
          new Error(`Meta API rate limit reached${data?.error?.message ? `: ${data.error.message}` : ""}`),
          {
            code: "META_BACKOFF",
            httpStatus: 429,
            retryAfterMs: Math.max(60000, Math.min(serverRetryAfter || 120000, 30 * 60 * 1000)),
            retryable: true,
          }
        );
      }

      throw Object.assign(
        new Error(`Meta API temporary error (HTTP ${response.status || 200})${data?.error?.message ? `: ${data.error.message}` : ""}`),
        { code: data?.error?.code || `META_HTTP_${response.status}`, httpStatus: response.status, retryable: true }
      );
    }

    if (!response.ok) {
      throw Object.assign(
        new Error(`Meta API request failed with HTTP ${response.status}.`),
        { code: `META_HTTP_${response.status}`, httpStatus: response.status }
      );
    }

    return { response, data };
  }
}

export async function acquireSyncLock(name = SYNC_LOCK_NAME, ttlSeconds = SYNC_LOCK_TTL_SECONDS, ownerToken = randomUUID()) {
  const client = await clientPromise;
  const db = client.db(DB_NAME);

  // This index is also declared in lib/indexes.js. Build it at most once per
  // process instead of on every acquisition (an extra DB round trip per sync).
  if (!globalThis.__adBuzzSyncLockIndexPromise) {
    globalThis.__adBuzzSyncLockIndexPromise = db
      .collection("syncLocks")
      .createIndex({ name: 1 }, { unique: true, background: true })
      .catch(() => {});
  }
  await globalThis.__adBuzzSyncLockIndexPromise;

  const now = new Date();
  try {
    const result = await db.collection("syncLocks").updateOne(
      {
        name,
        $or: [
          { locked: { $ne: true } },
          { expiresAt: { $lt: now } },
          { expiresAt: { $exists: false }, lockedAt: { $lt: new Date(now.getTime() - ttlSeconds * 1000) } },
        ],
      },
      { $set: { locked: true, ownerToken, lockedAt: now, expiresAt: new Date(now.getTime() + ttlSeconds * 1000) } },
      { upsert: true }
    );

    if (result.upsertedCount > 0 || result.modifiedCount > 0) {
      return true;
    }

    return false;
  } catch (err) {
    if (err.code === 11000) return false;
    throw err;
  }
}

export async function extendSyncLock(name = SYNC_LOCK_NAME, ownerToken, ttlSeconds = SYNC_LOCK_TTL_SECONDS) {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  const result = await db.collection("syncLocks").updateOne(
    { name, locked: true, ...(ownerToken ? { ownerToken } : {}) },
    { $set: { expiresAt: new Date(Date.now() + ttlSeconds * 1000) } }
  );
  return result.modifiedCount === 1;
}

export async function releaseSyncLock(name = SYNC_LOCK_NAME, ownerToken) {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  await db.collection("syncLocks").updateOne(
    { name, ...(ownerToken ? { ownerToken } : {}) },
    { $set: { locked: false }, $unset: { ownerToken: "" } }
  );
}

// Server-side throttle for manual "Refresh" actions so rapid clicks from
// one or many clients collapse into a single Meta sync (per scope).
export async function checkManualThrottle(scope = "manual:global", windowMs = 60000) {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  const now = new Date();
  const doc = await db.collection("syncLocks").findOne({ name: scope });
  if (doc?.throttledUntil && new Date(doc.throttledUntil) > now) {
    const waitSec = Math.ceil((new Date(doc.throttledUntil).getTime() - now.getTime()) / 1000);
    return { throttled: true, waitSec };
  }
  await db.collection("syncLocks").updateOne(
    { name: scope },
    { $set: { throttledUntil: new Date(Date.now() + windowMs) } },
    { upsert: true }
  );
  return { throttled: false, waitSec: 0 };
}

async function releaseStaleLocks() {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  await db.collection("syncLocks").updateMany(
    { locked: true, expiresAt: { $lt: new Date() } },
    { $set: { locked: false } }
  );
}

// Exported so the Advertising service layer reads the token through this
// existing service instead of keeping a second credential mechanism.
export async function getAccessToken() {
  const settings = await getMetaSettings();
  if (!settings?.accessToken) {
    throw new Error("Meta API access token not configured. Please configure in Meta API Settings.");
  }
  return settings.accessToken;
}

export async function testConnection() {
  const settings = await getMetaSettings();
  if (!settings?.accessToken) {
    return { success: false, message: "Access token not configured" };
  }
  if (!settings?.businessManagerId) {
    return { success: false, message: "Business Manager ID not configured" };
  }
  const url = `${GRAPH_API_BASE}/${settings.businessManagerId}?fields=id,name`;
  try {
    const res = await fetchWithTimeout(url, {
      headers: { Authorization: `Bearer ${settings.accessToken}` },
    });
    const data = await res.json();
    recordMetaApiTelemetry({ endpoint: "bm_test_connection", ok: !data?.error });
    if (data.error) {
      return { success: false, message: data.error.message };
    }
    return { success: true, message: `Connected to BM: ${data.name || data.id}` };
  } catch (err) {
    recordMetaApiTelemetry({ endpoint: "bm_test_connection", ok: false });
    return { success: false, message: err.message };
  }
}

// Meta field sets. NOTE on prepaid Funds mapping (Payment & Billing → Funds):
// - Top-level `balance` is documented by Meta as "Bill amount due", NOT the
//   prepaid "Available funds" shown in the Billing UI (community-confirmed
//   mismatch). The Funds value lives in `funding_source_details` (requires
//   MANAGE task permission on the ad account; STORED_BALANCE type = 20).
// - `funding_source_details` needs a fallback: tokens without MANAGE
//   permission fail the whole request, so on a field-level error we retry
//   with BASE fields and record prepaid as unavailable (never fake $0).
const META_ACCOUNT_BASE_FIELDS = "id,name,account_status,currency,balance,spend_cap,amount_spent,disable_reason";
const META_ACCOUNT_PREPAID_FIELDS = "funding_source_details,is_prepay_account";
const META_ACCOUNT_FIELDS = `${META_ACCOUNT_BASE_FIELDS},${META_ACCOUNT_PREPAID_FIELDS}`;

// Defensive parser for `funding_source_details` lives in lib/prepaid.js
// (imported above and re-exported). See that file for shape documentation.

function mapMetaAccount(acc, metrics, { syncId, apiSource } = {}) {
  if (!acc || typeof acc !== "object" || Array.isArray(acc) || !acc.id) {
    throw new Error("Meta account record is missing a valid id");
  }
  const parseStartedAt = Date.now();
  const prepaid = parsePrepaidBalance(acc.funding_source_details);
  addMetric(metrics, "fundingSourceParseMs", Date.now() - parseStartedAt);
  if (prepaid.raw) {
    addMetric(metrics, "parseWarningCount", 1);
    console.warn(JSON.stringify({
      event: "meta_sync.funding_source_parse_warning",
      syncId: syncId || null,
      apiSource: apiSource || "business_manager",
      metaAccountId: String(acc.id),
      shape: Array.isArray(acc.funding_source_details) ? "array" : typeof acc.funding_source_details,
    }));
  }
  const metaAccountId = String(acc.id);
  return {
    metaAccountId,
    name: acc.name || `Ad Account ${metaAccountId}`,
    accountStatus: acc.account_status,
    currency: acc.currency || "USD",
    balance: (acc.balance || 0) / 100,
    spendCap: (acc.spend_cap || 0) / 100,
    amountSpent: (acc.amount_spent || 0) / 100,
    disableReason: acc.disable_reason || null,
    // Prepaid "Funds" (Payment & Billing → Funds). null = unavailable
    // (no permission / non-prepay account / field absent) — never fake $0.
    prepaidBalance: prepaid.value,
    prepaidBalanceStatus: prepaid.status,
    isPrepayAccount: typeof acc.is_prepay_account === "boolean" ? acc.is_prepay_account : null,
    // Store raw funding_source_details for card/payment method parsing
    fundingSourceDetails: acc.funding_source_details || null,
  };
}

function isFieldPermissionError(data) {
  const msg = String(data?.error?.message || "");
  return /funding_source_details|is_prepay_account|unknown field|invalid field|permission|(#100)|(#200)/i.test(msg);
}

const MAX_META_PAGES = Math.min(
  Math.max(Number.parseInt(process.env.META_SYNC_MAX_PAGES || "100", 10) || 100, 1),
  1000
);

async function fetchPaginated(url, { token, metrics, edge, syncId, apiSource } = {}) {
  const accounts = [];
  let prepaidFallback = false;
  const visited = new Set();
  let page = 0;
  while (url) {
    if (page >= MAX_META_PAGES) {
      throw Object.assign(new Error(`Meta pagination exceeded the ${MAX_META_PAGES}-page safety limit.`), { code: "META_PAGINATION_LIMIT" });
    }
    const cleanUrl = stripAccessTokenFromUrl(url);
    if (visited.has(cleanUrl)) {
      throw Object.assign(new Error(`Meta returned a repeated pagination cursor for ${edge || "ad accounts"}.`), { code: "META_PAGINATION_LOOP" });
    }
    visited.add(cleanUrl);
    page++;
    addMetric(metrics, "metaPages", 1);
    const { data } = await requestMetaJson(cleanUrl, {
      token,
      endpoint: `bm_ad_accounts_${edge || "page"}`,
      metrics,
    });
    if (data.error) {
      // Fallback: token without MANAGE permission (or API version without
      // the field) rejects funding_source_details — retry with base fields
      // so balances/spend still sync and prepaid stays honestly unavailable.
      if (!prepaidFallback && isFieldPermissionError(data)) {
        console.warn(JSON.stringify({
          event: "meta_sync.prepaid_fields_fallback",
          syncId: syncId || null,
          apiSource: apiSource || "meta_graph",
          edge,
          metaErrorCode: data.error.code || null,
        }));
        prepaidFallback = true;
        await markPrepaidFieldsUnsupported(data.error.message);
        url = cleanUrl.replace(META_ACCOUNT_FIELDS, META_ACCOUNT_BASE_FIELDS);
        continue;
      }
      throw Object.assign(new Error(`Meta API error: ${data.error.message}`), {
        code: data.error.code,
        httpStatus: data.error.httpStatus,
      });
    }
    if (!Array.isArray(data.data)) {
      throw Object.assign(new Error("Meta ad-account response did not contain a data array."), { code: "META_INVALID_RESPONSE" });
    }
    addMetric(metrics, "recordsReceived", data.data.length);
    for (const rawAccount of data.data) {
      try {
        accounts.push(mapMetaAccount(rawAccount, metrics, { syncId, apiSource }));
      } catch {
        addMetric(metrics, "failedRecords", 1);
      }
    }
    url = data.paging?.next ? stripAccessTokenFromUrl(data.paging.next) : null;
  }
  return accounts;
}

export async function fetchAdAccountsFromBM({ metrics, syncId, apiSource } = {}) {
  const settings = await getMetaSettings();
  if (!settings?.businessManagerId) throw new Error("Business Manager ID not configured");
  const token = await getAccessToken();
  const bmId = settings.businessManagerId;
  const skipPrepaid = await isPrepaidFieldsUnsupported();
  const fields = skipPrepaid ? META_ACCOUNT_BASE_FIELDS : META_ACCOUNT_FIELDS;

  const paginationStartedAt = Date.now();
  const [ownedResult, clientResult] = await Promise.allSettled([
    fetchPaginated(`${GRAPH_API_BASE}/${bmId}/owned_ad_accounts?fields=${fields}&limit=100`, { token, metrics, edge: "owned", syncId, apiSource }),
    fetchPaginated(`${GRAPH_API_BASE}/${bmId}/client_ad_accounts?fields=${fields}&limit=100`, { token, metrics, edge: "client", syncId, apiSource }),
  ]);
  addMetric(metrics, "paginationWallMs", Date.now() - paginationStartedAt);
  if (ownedResult.status === "rejected") throw ownedResult.reason;
  if (clientResult.status === "rejected") throw clientResult.reason;
  const owned = ownedResult.value;
  const client = clientResult.value;

  const seen = new Set();
  const unique = [...owned, ...client].filter((acc) => {
    if (seen.has(acc.metaAccountId)) {
      addMetric(metrics, "skippedRecords", 1);
      return false;
    }
    seen.add(acc.metaAccountId);
    return true;
  });
  addMetric(metrics, "processedRecords", unique.length);
  return unique;
}

// Targeted fetch for exactly one ad account (webhook / priority path).
// Requests only the fields the dashboard displays; never the full BM list.
export async function fetchSingleAdAccountFromMeta(metaAccountIdRaw, { metrics, syncId, apiSource } = {}) {
  const token = await getAccessToken();
  const accountId = String(metaAccountIdRaw || "").replace(/^act_/, "");
  if (!accountId) throw new Error("metaAccountId required");
  const tryFetch = async (fields) => {
    const url = `${GRAPH_API_BASE}/act_${accountId}?fields=${fields}`;
    const { data } = await requestMetaJson(url, {
      token,
      endpoint: "single_ad_account",
      metaAccountId: `act_${accountId}`,
      metrics,
    });
    return data;
  };
  const skipPrepaid = await isPrepaidFieldsUnsupported();
  let data = await tryFetch(skipPrepaid ? META_ACCOUNT_BASE_FIELDS : META_ACCOUNT_FIELDS);
  if (!skipPrepaid && data.error && isFieldPermissionError(data)) {
    console.warn(JSON.stringify({
      event: "meta_sync.prepaid_fields_fallback",
      syncId: syncId || null,
      apiSource: apiSource || "single_ad_account",
      metaAccountId: `act_${accountId}`,
      metaErrorCode: data.error.code || null,
    }));
    await markPrepaidFieldsUnsupported(data.error.message);
    data = await tryFetch(META_ACCOUNT_BASE_FIELDS);
  }
  if (data.error) {
    throw Object.assign(new Error(`Meta API error: ${data.error.message}`), { code: data.error.code });
  }
  const parseStartedAt = Date.now();
  const prepaid = parsePrepaidBalance(data.funding_source_details);
  addMetric(metrics, "fundingSourceParseMs", Date.now() - parseStartedAt);
  if (prepaid.raw) addMetric(metrics, "parseWarningCount", 1);
  if (prepaid.raw) {
    console.warn(JSON.stringify({
      event: "meta_sync.funding_source_parse_warning",
      syncId: syncId || null,
      apiSource: apiSource || "single_ad_account",
      metaAccountId: `act_${accountId}`,
      shape: Array.isArray(data.funding_source_details) ? "array" : typeof data.funding_source_details,
    }));
  }
  return {
    metaAccountId: data.id?.startsWith("act_") ? data.id : `act_${data.id || accountId}`,
    name: data.name || `Ad Account ${accountId}`,
    accountStatus: data.account_status,
    currency: data.currency || "USD",
    balance: (data.balance || 0) / 100,
    spendCap: (data.spend_cap || 0) / 100,
    amountSpent: (data.amount_spent || 0) / 100,
    disableReason: data.disable_reason || null,
    prepaidBalance: prepaid.value,
    prepaidBalanceStatus: prepaid.status,
    isPrepayAccount: typeof data.is_prepay_account === "boolean" ? data.is_prepay_account : null,
    // Store raw funding_source_details for card/payment method parsing
    fundingSourceDetails: data.funding_source_details || null,
  };
}

export async function fetchAdAccountInsights(metaAccountIdRaw, { metrics } = {}) {
  const token = await getAccessToken();
  const accountId = metaAccountIdRaw.replace("act_", "");
  const url = `${GRAPH_API_BASE}/act_${accountId}/insights?fields=spend,impressions,clicks,cpc,ctr,cpm,cpp&date_preset=this_month&level=account&limit=1`;

  const { data } = await requestMetaJson(url, {
    token,
    endpoint: "account_insights",
    metaAccountId: `act_${accountId}`,
    metrics,
  });
  if (data.error) {
    throw Object.assign(new Error(`Meta API error: ${data.error.message}`), { code: data.error.code });
  }

  if (data.data && data.data.length > 0) {
    const d = data.data[0];
    return {
      spend: parseFloat(d.spend || 0),
      impressions: parseInt(d.impressions || 0),
      clicks: parseInt(d.clicks || 0),
      cpc: parseFloat(d.cpc || 0),
      ctr: parseFloat(d.ctr || 0),
      cpm: parseFloat(d.cpm || 0),
      dateStart: d.date_start,
      dateEnd: d.date_end,
    };
  }
  return { spend: 0, impressions: 0, clicks: 0, cpc: 0, ctr: 0, cpm: 0, dateStart: null, dateEnd: null };
}

export async function updateSpendCap(metaAccountIdRaw, newCapInDollars) {
  const backoffMs = await getBackoffRemainingMs();
  if (backoffMs > 0) {
    const err = new Error(`Meta API rate-limit cooldown active. Retry in ${Math.ceil(backoffMs / 1000)}s.`);
    err.source = "meta";
    err.code = "META_BACKOFF";
    err.metaCode = "META_BACKOFF";
    throw err;
  }
  const budget = await consumeMetaRateBudget();
  if (!budget.allowed) {
    const err = new Error(`Local Meta API limit (${budget.limit}/min) reached. Retry in ${Math.ceil(budget.retryAfterMs / 1000)}s.`);
    err.source = "meta";
    err.code = "META_BACKOFF";
    err.metaCode = "META_BACKOFF";
    throw err;
  }
  const token = await getAccessToken();
  const accountId = metaAccountIdRaw.replace("act_", "");
  const url = `${GRAPH_API_BASE}/act_${accountId}`;

  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ spend_cap: dollarsToMetaAccountSpendCap(newCapInDollars) }),
  });
  await recordRateUsage(res.headers).catch(() => 0);
  const data = await res.json();
  const rateLimited = Boolean(data?.error && isRateLimitError({ code: data.error.code, message: String(data.error.message || ""), httpStatus: res.status }));
  recordMetaApiTelemetry({
    endpoint: "update_spend_cap",
    metaAccountId: `act_${accountId}`,
    ok: !data?.error,
    rateLimited,
  });
  if (data.error) {
    const message = String(data.error.message || "Unknown Meta API error");
    if (rateLimited) {
      await recordRateLimitHit().catch(() => {});
    }
    const error = new Error(`Meta API error: ${message}`);
    // Preserve Meta-side diagnostics so callers can distinguish a Meta
    // permission/token/account problem from an internal app authorization
    // failure. The access token is never included.
    error.source = "meta";
    error.metaCode = data.error.code;
    error.metaSubcode = data.error.error_subcode;
    error.metaType = data.error.type;
    error.metaTraceId = data.error.fbtrace_id;
    error.httpStatus = res.status;
    error.metaPermission =
      data.error.code === 200 ||
      data.error.code === 10 ||
      data.error.code === 294 ||
      /permission|ads_management|ads_read|ad account owner has not grant/i.test(message);
    throw error;
  }
  return data;
}

export async function syncAllAdAccounts(accountIds, apiSource = "unspecified") {
  await releaseStaleLocks();

  const syncId = randomUUID();
  const startTime = Date.now();
  const startedAt = new Date(startTime).toISOString();
  const lockOwner = randomUUID();
  const metrics = {
    metaApiResponseMs: 0,
    responseJsonParseMs: 0,
    rateUsageWriteMs: 0,
    databaseReadMs: 0,
    databaseWriteMs: 0,
    duplicateDetectionMs: 0,
    retryCount: 0,
    recordsReceived: 0,
    processedRecords: 0,
    failedRecords: 0,
    skippedRecords: 0,
  };
  console.log(JSON.stringify({ event: "meta_sync.started", syncId, apiSource, startedAt, adAccountId: null }));
  const lockAcquired = await acquireSyncLock(SYNC_LOCK_NAME, SYNC_LOCK_TTL_SECONDS, lockOwner);
  if (!lockAcquired) {
    return { success: false, message: "Sync already running. Please wait.", locked: true };
  }
  const lockHeartbeat = setInterval(() => {
    void extendSyncLock(SYNC_LOCK_NAME, lockOwner).then((extended) => {
      if (!extended) console.warn(JSON.stringify({ event: "meta_sync.lock_renewal_failed", syncId, apiSource }));
    }).catch((error) => {
      console.error(JSON.stringify({ event: "meta_sync.lock_renewal_error", syncId, apiSource, failureReason: error.message }));
    });
  }, 60000);
  lockHeartbeat.unref?.();

  let successCount = 0;
  let errorCount = 0;
  let retryableFailure = null;
  const errors = [];

  try {
    let readStartedAt = Date.now();
    const allAccounts = accountIds && accountIds.length > 0
      ? (await getAllAdAccounts()).filter(a => accountIds.includes(a._id.toString()))
      : await getAllAdAccountsForSync();
    metrics.databaseReadMs += Date.now() - readStartedAt;
    metrics.recordsReceived = allAccounts.length;
    if (allAccounts.length === 0) {
      const completedAt = new Date().toISOString();
      const details = {
        syncId,
        apiSource,
        adAccountId: null,
        startedAt,
        completedAt,
        totalDurationMs: Date.now() - startTime,
        ...metrics,
        successCount: 0,
        errorCount: 0,
        failureReason: null,
      };
      console.log(JSON.stringify({ event: "meta_sync.completed", ...details }));
      await createSyncLog({ type: "info", message: "No assigned ad accounts found to sync", details });
      return { success: true, synced: 0, errors: 0 };
    }

    const client = await clientPromise;
    const db = client.db(DB_NAME);
    readStartedAt = Date.now();
    const metaAccountsData = await db.collection("metaAdAccounts")
      .find({})
      .project({ metaAccountId: 1, accountStatus: 1, currency: 1 })
      .toArray();
    metrics.databaseReadMs += Date.now() - readStartedAt;
    const metaByAccountId = {};
    const duplicateStartedAt = Date.now();
    for (const ma of metaAccountsData) {
      metaByAccountId[ma.metaAccountId] = ma;
    }
    metrics.duplicateDetectionMs += Date.now() - duplicateStartedAt;

    const successfulUpdates = [];
      let accountSuccessCount = 0;

    for (const acc of allAccounts) {
      if (!acc.metaAccountId) {
        errorCount++;
        metrics.failedRecords++;
        errors.push(`${acc.name || acc.accountId}: No Meta Account ID`);
        continue;
      }

      if (acc.lastSyncedAt && (Date.now() - new Date(acc.lastSyncedAt).getTime()) < SYNC_COOLDOWN_MS) {
        metrics.skippedRecords++;
        continue;
      }

      try {
        const metaAccount = metaByAccountId[acc.metaAccountId];
        let accountStatus = acc.status;
        if (metaAccount) {
          switch (metaAccount.accountStatus) {
            case 1: accountStatus = "active"; break;
            case 2: accountStatus = "disabled"; break;
            case 3:
            case 7:
            case 8:
            case 9: accountStatus = "paused"; break;
            case 100:
            case 101:
            case 202: accountStatus = "disabled"; break;
            default: accountStatus = "unknown";
          }
        }

        const accountRequestStartedAt = Date.now();
        const insights = await fetchAdAccountInsights(acc.metaAccountId, { metrics });
        console.log(JSON.stringify({
          event: "meta_sync.account_completed",
          syncId,
          apiSource,
          metaAccountId: acc.metaAccountId,
          apiDurationMs: Date.now() - accountRequestStartedAt,
        }));
        successfulUpdates.push({
          id: acc._id.toString(),
          updates: {
            status: accountStatus,
            spent: insights.spend,
            currency: metaAccount?.currency || acc.currency || "USD",
            lastSyncedAt: new Date(),
            lastAttemptedSyncAt: new Date(),
            syncStatus: "synced",
            syncError: null,
            lastInsights: {
              impressions: insights.impressions,
              clicks: insights.clicks,
              cpc: insights.cpc,
              ctr: insights.ctr,
              cpm: insights.cpm,
              dateStart: insights.dateStart,
              dateEnd: insights.dateEnd,
            },
          },
        });
        accountSuccessCount++;
      } catch (accErr) {
        errorCount++;
        metrics.failedRecords++;
        if (
          accErr.retryable ||
          accErr.type === "network" ||
          accErr.type === "rate_limit" ||
          accErr?.code === "META_BACKOFF" ||
          accErr?.httpStatus === 429 ||
          accErr?.httpStatus >= 500
        ) {
          retryableFailure = retryableFailure || accErr;
        }
        errors.push(`${acc.name || acc.accountId}: ${accErr.message}`);
        console.warn(JSON.stringify({
          event: "meta_sync.account_failed",
          syncId,
          apiSource,
          metaAccountId: acc.metaAccountId || null,
          failureReason: accErr.message,
        }));
        // A failed attempt must NOT advance lastSyncedAt: that timestamp
        // means "last successful sync" and the UI renders it as freshness.
        // lastAttemptedSyncAt records the failed attempt instead.
        successfulUpdates.push({
          id: acc._id.toString(),
          updates: {
            syncStatus: "error",
            syncError: accErr.message,
            lastAttemptedSyncAt: new Date(),
          },
        });
        if (isRateLimitError(accErr) || accErr?.code === "META_BACKOFF") {
          console.warn("[meta-sync] Aborting remaining insights sync due to Meta rate limit / backoff.");
          break;
        }
      }
    }
    const writeStartedAt = Date.now();
    await updateAdAccountsBatch(successfulUpdates);
    metrics.databaseWriteMs += Date.now() - writeStartedAt;
    successCount = accountSuccessCount;
    metrics.processedRecords = successCount;

    emitToChannel("admin:meta", "sync", { state: "done", successCount, errorCount });

    const duration = Date.now() - startTime;
    const summary = `Sync completed in ${duration}ms. ${successCount} success, ${errorCount} errors.`;
    const completedAt = new Date().toISOString();
    const details = {
      syncId,
      apiSource,
      adAccountId: null,
      startedAt,
      completedAt,
      totalDurationMs: duration,
      ...metrics,
      successCount,
      errorCount,
      failureReason: retryableFailure?.message || null,
    };
    console.log(JSON.stringify({ event: "meta_sync.completed", ...details }));
    await createSyncLog({
      type: errorCount > 0 ? "warning" : "success",
      message: summary,
      details: { ...details, errors: errors.slice(0, 10) },
      duration,
    });

    return {
      success: !retryableFailure,
      synced: successCount,
      errors: errorCount,
      duration,
      syncId,
      retryable: Boolean(retryableFailure),
      code: retryableFailure?.code,
      httpStatus: retryableFailure?.httpStatus,
      retryAfterMs: retryableFailure?.retryAfterMs,
      message: retryableFailure?.message,
    };
  } catch (err) {
    const duration = Date.now() - startTime;
    const failure = {
      syncId,
      apiSource,
      adAccountId: null,
      startedAt,
      completedAt: new Date().toISOString(),
      totalDurationMs: duration,
      ...metrics,
      failureReason: err.message,
      errorCode: err.code || null,
    };
    console.error(JSON.stringify({ event: "meta_sync.failed", ...failure }));
    await createSyncLog({ type: "error", message: `Sync failed: ${err.message}`, duration, details: failure });
    return { success: false, message: err.message, retryable: err.retryable, httpStatus: err.httpStatus, code: err.code };
  } finally {
    clearInterval(lockHeartbeat);
    await releaseSyncLock(SYNC_LOCK_NAME, lockOwner).catch((error) => {
      console.error(JSON.stringify({ event: "meta_sync.lock_release_error", syncId, apiSource, failureReason: error.message }));
    });
  }
}
