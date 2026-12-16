// Centralized, server-only Meta Graph / Marketing API client.
//
// Rules enforced here:
//  - Tokens are resolved server-side only (see ./credentials).
//  - Full URLs (which contain access_token) are NEVER logged or returned.
//  - Every request has a timeout, usage tracking and bounded retry/backoff.
//  - Field-level permission errors degrade gracefully instead of faking data.

import { fetchWithTimeout } from "@/lib/httpUtil";
import { GRAPH_BASE, metaAccountId, META_ACCOUNT_STATUS } from "./constants";
import { getMetaCredentials } from "./credentials";
import { consumeMetaRateBudget } from "./configCache";
import { verifyCampaignAccountMatch } from "../syncMath";
import { parsePrepaidBalance } from "../prepaid";
import {
  isPrepaidFieldsUnsupported,
  markPrepaidFieldsUnsupported,
  recordMetaApiTelemetry,
} from "../metaSyncState";
import {
  MetaApiError,
  classifyMetaError,
  getSharedBackoffRemaining,
  recordSharedRateLimit,
  recordSharedUsage,
} from "./errors";

// Page sizes for list endpoints. Large account/campaign lists must never be
// fetched in full just to render a table page: Meta returns cursor-based pages
// and an exact `summary.total_count`, so we request only the visible slice.
export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

function clampedLimit(raw, fallback = DEFAULT_PAGE_SIZE) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), MAX_PAGE_SIZE) : fallback;
}

const BASE_ACCOUNT_FIELDS = "id,name,account_status,currency,balance,spend_cap,amount_spent,disable_reason,business_name,timezone_name";
const PREPAID_ACCOUNT_FIELDS = "funding_source_details,is_prepay_account";
const ALL_ACCOUNT_FIELDS = `${BASE_ACCOUNT_FIELDS},${PREPAID_ACCOUNT_FIELDS}`;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isUnsupportedField(err) {
  return err?.type === "unsupported_field";
}

/**
 * Low-level Graph request. `params` are added as query parameters except
 * `access_token`, which is appended here from the server-side credential
 * store. `path` may be a full URL returned by Meta paging (still tokenized
 * server-side); the token query parameter is replaced, never duplicated.
 */
export async function graphRequest(path, { params = {}, method = "GET", body, key = "meta", attempt = 0 } = {}) {
  const creds = await getMetaCredentials();
  if (!creds.accessToken) {
    throw new MetaApiError("Meta API is not configured. Add the access token once in Admin → Meta API Settings (/admin/meta-api).", { type: "not_configured" });
  }

  const backoff = await getSharedBackoffRemaining(key);
  if (backoff > 0) {
    throw new MetaApiError(`Meta API is cooling down after rate limiting. Retry in ${Math.ceil(backoff / 1000)}s.`, { type: "rate_limit" });
  }

  if (attempt === 0) {
    const budget = await consumeMetaRateBudget();
    if (!budget.allowed) {
      throw new MetaApiError(
        `Local Meta API limit (${budget.limit}/min) reached. Retry in ${Math.ceil(budget.retryAfterMs / 1000)}s.`,
        { status: 429, type: "rate_limit" }
      );
    }
  }

  let url;
  if (/^https:\/\//i.test(path)) {
    url = new URL(path);
    url.searchParams.delete("access_token");
  } else {
    url = new URL(`${GRAPH_BASE()}/${String(path).replace(/^\//, "")}`);
  }
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }

  const headers = { Authorization: `Bearer ${creds.accessToken}` };
  if (method === "POST") headers["Content-Type"] = "application/json";

  let res;
  let data;
  try {
    res = await fetchWithTimeout(url.toString(), {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    await recordSharedUsage(res.headers, key);
    data = await res.json();
    recordMetaApiTelemetry({
      endpoint: url.pathname,
      metaAccountId: /^act_\d+$/i.test(String(key || "")) ? key : "",
      ok: !data?.error,
      rateLimited: Boolean(data?.error && classifyMetaError(data, res.status).type === "rate_limit"),
    });
  } catch (err) {
    recordMetaApiTelemetry({
      endpoint: url.pathname,
      metaAccountId: /^act_\d+$/i.test(String(key || "")) ? key : "",
      ok: false,
    });
    const transient = !res || res.status >= 500 || /timed out|network|fetch failed/i.test(String(err?.message || ""));
    if (transient && attempt < 2) {
      await sleep(400 * Math.pow(2, attempt));
      return graphRequest(path, { params, method, body, key, attempt: attempt + 1 });
    }
    throw new MetaApiError(String(err?.message || "Meta request failed").replace(/https?:\/\/\S+/g, "Meta API endpoint"), { type: "network" });
  }

  if (data?.error) {
    const err = classifyMetaError(data, res.status);
    if (err.type === "rate_limit") {
      const retryAfter = Number(res.headers?.get?.("retry-after")) * 1000 || 120000;
      await recordSharedRateLimit(key, retryAfter);
      throw err;
    }
    if (res.status >= 500 && attempt < 2) {
      await sleep(400 * Math.pow(2, attempt));
      return graphRequest(path, { params, method, body, key, attempt: attempt + 1 });
    }
    throw err;
  }

  return data;
}

/** Walk a paginated edge with a bounded page count. */
export async function graphPaged(path, params = {}, { maxPages = 10, key = "meta" } = {}) {
  const rows = [];
  let after = null;
  let pages = 0;
  while (pages < maxPages) {
    const pageParams = { ...params, limit: Math.min(Number(params.limit) || 100, 100) };
    if (after) pageParams.after = after;
    const data = await graphRequest(path, { params: pageParams, key });
    rows.push(...(Array.isArray(data?.data) ? data.data : []));
    pages++;
    const nextCursor = data?.paging?.cursors?.after || null;
    if (!nextCursor || nextCursor === after) break;
    after = nextCursor;
  }
  return rows;
}

const MAX_BATCH_SIZE = 50;

/** Build a Meta Batch `relative_url` without leaking an access token. */
export function toRelativeGraphUrl(path, params = {}) {
  let cleanPath;
  const search = new URLSearchParams();
  if (/^https:\/\//i.test(String(path || ""))) {
    const u = new URL(path);
    u.searchParams.delete("access_token");
    cleanPath = u.pathname.replace(/^\/v\d+(?:\.\d+)?\//, "").replace(/^\//, "");
    for (const [k, v] of u.searchParams.entries()) search.set(k, v);
  } else {
    cleanPath = String(path || "").replace(/^\//, "");
  }
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== "") {
      search.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    }
  }
  const qs = search.toString();
  return qs ? `${cleanPath}?${qs}` : cleanPath;
}

function parseBatchItem(item) {
  if (!item || typeof item !== "object") {
    return { ok: false, retryable: true, error: new MetaApiError("Empty Meta batch sub-response.", { type: "network" }) };
  }
  let parsed = {};
  try {
    parsed = item.body ? JSON.parse(item.body) : {};
  } catch {
    return { ok: false, retryable: item.code >= 500, error: new MetaApiError("Invalid JSON in Meta batch response.", { status: item.code, type: "api_error" }) };
  }
  if (item.code >= 200 && item.code < 300 && !parsed?.error) {
    return { ok: true, data: parsed };
  }
  const err = classifyMetaError(parsed, item.code);
  // Never retry rate-limited sub-requests into an active throttle.
  const retryable = item.code >= 500 && err.type !== "rate_limit";
  return { ok: false, retryable, error: err };
}

async function runBatchChunk(chunk, { creds, key = "meta", attempt = 0 }) {
  const backoff = await getSharedBackoffRemaining(key);
  if (backoff > 0) {
    throw new MetaApiError(`Meta API is cooling down after rate limiting. Retry in ${Math.ceil(backoff / 1000)}s.`, { type: "rate_limit" });
  }

  if (attempt === 0) {
    const budget = await consumeMetaRateBudget();
    if (!budget.allowed) {
      throw new MetaApiError(
        `Local Meta API limit (${budget.limit}/min) reached. Retry in ${Math.ceil(budget.retryAfterMs / 1000)}s.`,
        { status: 429, type: "rate_limit" }
      );
    }
  }

  const batchPayload = chunk.map((req) => ({
    method: req.method || "GET",
    relative_url: toRelativeGraphUrl(req.path, req.params),
  }));
  const form = new URLSearchParams();
  form.set("batch", JSON.stringify(batchPayload));

  let res;
  let data;
  try {
    res = await fetchWithTimeout(`${GRAPH_BASE()}/`, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.accessToken}` },
      body: form,
    });
    await recordSharedUsage(res.headers, key);
    data = await res.json();
    recordMetaApiTelemetry({
      endpoint: "batch",
      ok: !data?.error,
      rateLimited: Boolean(data?.error && classifyMetaError(data, res.status).type === "rate_limit"),
    });
  } catch (err) {
    recordMetaApiTelemetry({ endpoint: "batch", ok: false });
    const transient = !res || res.status >= 500 || /timed out|network|fetch failed/i.test(String(err?.message || ""));
    if (transient && attempt < 2) {
      await sleep(400 * Math.pow(2, attempt));
      return runBatchChunk(chunk, { creds, key, attempt: attempt + 1 });
    }
    throw new MetaApiError(String(err?.message || "Meta batch request failed").replace(/https?:\/\/\S+/g, "Meta API endpoint"), { type: "network" });
  }

  if (data && !Array.isArray(data) && data.error) {
    const err = classifyMetaError(data, res.status);
    if (err.type === "rate_limit") {
      const retryAfter = Number(res.headers?.get?.("retry-after")) * 1000 || 120000;
      await recordSharedRateLimit(key, retryAfter);
      throw err;
    }
    if (res.status >= 500 && attempt < 2) {
      await sleep(400 * Math.pow(2, attempt));
      return runBatchChunk(chunk, { creds, key, attempt: attempt + 1 });
    }
    throw err;
  }

  if (!Array.isArray(data)) {
    throw new MetaApiError("Unexpected Meta batch response shape.", { type: "api_error" });
  }

  const parsed = chunk.map((_, idx) => parseBatchItem(data[idx]));
  if (parsed.some((p) => !p.ok && p.error?.type === "rate_limit")) {
    const retryAfter = Number(res.headers?.get?.("retry-after")) * 1000 || 120000;
    await recordSharedRateLimit(key, retryAfter);
    return parsed;
  }
  // Retry only transient 5xx sub-requests once without duplicating successful items.
  if (attempt < 1) {
    const retryIndices = [];
    for (let i = 0; i < parsed.length; i++) {
      if (!parsed[i].ok && parsed[i].retryable) retryIndices.push(i);
    }
    if (retryIndices.length > 0 && retryIndices.length < chunk.length) {
      await sleep(500);
      const retried = await runBatchChunk(retryIndices.map((i) => chunk[i]), { creds, key, attempt: attempt + 1 });
      retryIndices.forEach((origIdx, j) => { parsed[origIdx] = retried[j]; });
    }
  }
  return parsed;
}

/**
 * Execute many independent Meta Graph GET requests via Meta's Batch API
 * (up to 50 sub-requests per HTTP POST, bounded concurrency).
 */
export async function graphBatch(requests, { concurrency = 4, batchSize = MAX_BATCH_SIZE, key = "meta" } = {}) {
  if (!Array.isArray(requests) || !requests.length) return [];
  const creds = await getMetaCredentials();
  if (!creds.accessToken) {
    throw new MetaApiError("Meta API is not configured. Add the access token once in Admin → Meta API Settings (/admin/meta-api).", { type: "not_configured" });
  }
  const size = Math.min(Math.max(1, Number(batchSize) || MAX_BATCH_SIZE), MAX_BATCH_SIZE);
  const chunks = [];
  for (let i = 0; i < requests.length; i += size) {
    chunks.push({ offset: i, items: requests.slice(i, i + size) });
  }
  const out = new Array(requests.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, chunks.length) }, async () => {
    while (cursor < chunks.length) {
      const chunk = chunks[cursor++];
      try {
        const results = await runBatchChunk(chunk.items, { creds, key });
        for (let i = 0; i < results.length; i++) out[chunk.offset + i] = results[i];
      } catch (err) {
        const publicErr = err instanceof MetaApiError ? err : new MetaApiError(err?.message || "Batch failed", { type: "network" });
        for (let i = 0; i < chunk.items.length; i++) out[chunk.offset + i] = { ok: false, error: publicErr };
      }
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Execute batched Graph requests and follow `paging.next` across only the
 * items that return additional pages (up to `maxPages` rounds).
 */
export async function graphBatchPaged(requests, { maxPages = 5, concurrency = 4, key = "meta" } = {}) {
  if (!Array.isArray(requests) || !requests.length) return [];
  const firstPage = await graphBatch(requests, { concurrency, key });
  const out = firstPage.map((res) => {
    if (!res.ok) return res;
    return {
      ok: true,
      rows: Array.isArray(res.data?.data) ? [...res.data.data] : [],
      summary: res.data?.summary || null,
      next: res.data?.paging?.next || null,
    };
  });

  let page = 1;
  while (page < maxPages) {
    const pending = [];
    for (let i = 0; i < out.length; i++) {
      if (out[i].ok && out[i].next) pending.push({ idx: i, path: out[i].next });
    }
    if (!pending.length) break;
    const nextResults = await graphBatch(pending.map((p) => ({ path: p.path })), { concurrency, key });
    for (let j = 0; j < pending.length; j++) {
      const target = out[pending[j].idx];
      const nextRes = nextResults[j];
      if (!nextRes.ok) {
        target.next = null;
        continue;
      }
      if (Array.isArray(nextRes.data?.data)) target.rows.push(...nextRes.data.data);
      target.next = nextRes.data?.paging?.next || null;
    }
    page++;
  }
  return out.map(({ next, ...rest }) => rest);
}

/* --------------------------- Connection -------------------------------- */

export async function testMetaConnection() {
  const creds = await getMetaCredentials();
  if (!creds.accessToken) {
    return { connected: false, reason: "not_configured", message: "No Meta access token configured.", source: creds.source };
  }
  try {
    const [me, perms] = await Promise.all([
      graphRequest("me", { params: { fields: "id,name" }, key: "auth" }),
      graphRequest("me/permissions", { params: { fields: "permission,status" }, key: "auth" }).catch(() => ({ data: [] })),
    ]);
    const granted = (perms.data || [])
      .filter((p) => String(p.status).toLowerCase() === "granted")
      .map((p) => p.permission);
    return {
      connected: true,
      source: creds.source,
      tokenFingerprint: creds.tokenFingerprint,
      appId: creds.appId || null,
      identity: { id: me.id || null, name: me.name || null },
      grantedPermissions: granted,
      expiresAt: creds.expiresAt || null,
      message: "Connected to Meta Graph API.",
    };
  } catch (err) {
    return {
      connected: false,
      source: creds.source,
      tokenFingerprint: creds.tokenFingerprint,
      reason: err.type || "unknown",
      message: err.message,
      grantedPermissions: [],
    };
  }
}

/* --------------------------- Ad accounts ------------------------------- */

function mapAccount(acc) {
  if (!acc || typeof acc !== "object" || Array.isArray(acc) || !acc.id) {
    throw new Error("Meta ad-account record is missing a valid id");
  }
  const prepaid = parsePrepaidBalance(acc.funding_source_details);
  const statusCode = Number(acc.account_status);
  const statusInfo = META_ACCOUNT_STATUS[statusCode] || { label: "Unknown", health: "warning" };
  return {
    metaAccountId: acc.id ? (String(acc.id).startsWith("act_") ? String(acc.id) : `act_${acc.id}`) : null,
    name: acc.name || `Ad Account ${acc.id || ""}`,
    accountStatus: statusCode,
    statusLabel: statusInfo.label,
    health: statusInfo.health,
    currency: acc.currency || "USD",
    balance: Number.isFinite(Number(acc.balance)) ? Number(acc.balance) / 100 : null,
    spendCap: Number.isFinite(Number(acc.spend_cap)) ? Number(acc.spend_cap) / 100 : null,
    amountSpent: Number.isFinite(Number(acc.amount_spent)) ? Number(acc.amount_spent) / 100 : null,
    disableReason: acc.disable_reason ?? null,
    businessName: acc.business_name || null,
    timezone: acc.timezone_name || null,
    prepaidBalance: prepaid.value,
    prepaidBalanceStatus: prepaid.status,
    isPrepayAccount: typeof acc.is_prepay_account === "boolean" ? acc.is_prepay_account : null,
  };
}

function mapAccountRows(rows, path) {
  if (!Array.isArray(rows)) {
    throw new MetaApiError("Meta ad-account response did not contain a data array.", { type: "invalid_response" });
  }
  const mapped = [];
  for (let index = 0; index < rows.length; index++) {
    try {
      mapped.push(mapAccount(rows[index]));
    } catch (error) {
      console.warn(JSON.stringify({
        event: "meta_sync.invalid_ad_account_record",
        apiSource: "advertising",
        endpoint: String(path).slice(0, 100),
        recordIndex: index,
        failureReason: error.message,
      }));
    }
  }
  return mapped;
}

async function fetchAccountsWithFallback(path, params) {
  const skipPrepaid = await isPrepaidFieldsUnsupported();
  const initialFields = skipPrepaid ? BASE_ACCOUNT_FIELDS : ALL_ACCOUNT_FIELDS;
  try {
    const rows = await graphPaged(path, { ...params, fields: initialFields });
    return mapAccountRows(rows, path);
  } catch (err) {
    if (skipPrepaid || !isUnsupportedField(err)) throw err;
    await markPrepaidFieldsUnsupported(err.message);
    const rows = await graphPaged(path, { ...params, fields: BASE_ACCOUNT_FIELDS });
    return mapAccountRows(rows, path);
  }
}

/** Accounts the current token can actually reach (not an unverified BM list). */
export async function getAccessibleAdAccounts() {
  const accounts = await fetchAccountsWithFallback("me/adaccounts", { limit: 100 });
  const seen = new Set();
  return accounts.filter((a) => {
    if (!a.metaAccountId || seen.has(a.metaAccountId)) return false;
    seen.add(a.metaAccountId);
    return true;
  });
}

export async function getAdAccount(rawAccountId) {
  const id = metaAccountId(rawAccountId);
  if (!id) throw new MetaApiError("Invalid ad account id.", { type: "invalid_request" });
  const skipPrepaid = await isPrepaidFieldsUnsupported();
  const initialFields = skipPrepaid ? BASE_ACCOUNT_FIELDS : ALL_ACCOUNT_FIELDS;
  try {
    const data = await graphRequest(id, { params: { fields: initialFields }, key: id });
    return mapAccount({ ...data, id: data.id || id });
  } catch (err) {
    if (skipPrepaid || !isUnsupportedField(err)) throw err;
    await markPrepaidFieldsUnsupported(err.message);
    const data = await graphRequest(id, { params: { fields: BASE_ACCOUNT_FIELDS }, key: id });
    return mapAccount({ ...data, id: data.id || id });
  }
}

/* --------------------------- Campaigns --------------------------------- */

// `delivery_info` is not a valid field on current Graph API versions (Meta
// returns "(#100) Tried accessing nonexisting field (delivery_info)"), which
// made every campaign request fail. Keep only documented fields; a minimal
// fallback covers tokens/versions that reject additional optional fields.
const CAMPAIGN_FIELDS = "id,name,status,objective,created_time,start_time,stop_time,daily_budget,lifetime_budget,budget_remaining,configured_status,effective_status";
const MINIMAL_CAMPAIGN_FIELDS = "id,name,status,objective,created_time,daily_budget,lifetime_budget";

function mapCampaignRow(c) {
  return {
    id: c.id || null,
    name: c.name || `Campaign ${c.id || ""}`,
    status: c.status || c.effective_status || "UNKNOWN",
    effectiveStatus: c.effective_status || c.status || "UNKNOWN",
    objective: c.objective || null,
    createdTime: c.created_time || null,
    startTime: c.start_time || null,
    stopTime: c.stop_time || null,
    dailyBudget: Number.isFinite(Number(c.daily_budget)) ? Number(c.daily_budget) / 100 : null,
    lifetimeBudget: Number.isFinite(Number(c.lifetime_budget)) ? Number(c.lifetime_budget) / 100 : null,
    budgetRemaining: Number.isFinite(Number(c.budget_remaining)) ? Number(c.budget_remaining) / 100 : null,
    deliveryInfo: c.delivery_info || null,
  };
}

/**
 * Fetch exactly ONE cursor-based page of a Meta list edge. This is the read
 * path for the campaigns/adsets/ads tables: previously they walked up to 10
 * pages and returned every row even though the UI renders 12 at a time.
 * Meta's `summary.total_count` supplies the exact total without a second
 * request, and status/search filters are pushed down to the API.
 */
export async function getListPage(rawAccountId, kind, { status = "all", search = "", limit, after, campaignId, adSetId } = {}) {
  const id = metaAccountId(rawAccountId);
  if (!id) throw new MetaApiError("Invalid ad account id.", { type: "invalid_request" });
  const edge = ["campaigns", "adsets", "ads"].includes(kind) ? kind : "campaigns";
  const fields = edge === "campaigns" ? CAMPAIGN_FIELDS
    : edge === "adsets" ? "id,name,status,effective_status,campaign_id,daily_budget,lifetime_budget,created_time"
      : "id,name,status,effective_status,campaign_id,adset_id,created_time,creative{thumbnail_url,image_url}";
  const minimalFields = edge === "campaigns" ? MINIMAL_CAMPAIGN_FIELDS : "id,name,status";
  const pageSize = clampedLimit(limit);
  const params = { fields, limit: pageSize, summary: "total_count" };
  if (after) params.after = after;
  const filtering = [];
  if (edge === "campaigns") {
    const statusValue = status && status !== "all"
      ? [String(status).toUpperCase()]
      : ["ACTIVE", "PAUSED", "ARCHIVED"];
    filtering.push({ field: "effective_status", operator: "IN", value: statusValue });
  }
  if (campaignId) filtering.push({ field: "campaign.id", operator: "EQUAL", value: [String(campaignId)] });
  if (adSetId) filtering.push({ field: "adset.id", operator: "EQUAL", value: [String(adSetId)] });
  if (search) filtering.push({ field: edge === "campaigns" ? "campaign.name" : "name", operator: "CONTAIN", value: [String(search)] });
  if (filtering.length) params.filtering = filtering;

  let data;
  try {
    data = await graphRequest(`${id}/${edge}`, { params, key: id });
  } catch (err) {
    // Only retry when the new name filter or optional fields are unsupported.
    // A rate limit / transient failure must propagate, not double the load.
    if (!search && !isUnsupportedField(err)) throw err;
    const retry = { ...params, fields: minimalFields };
    if (search) {
      retry.filtering = filtering.filter((f) => f.operator !== "CONTAIN");
      if (!retry.filtering.length) delete retry.filtering;
    }
    data = await graphRequest(`${id}/${edge}`, { params: retry, key: id });
    if (search) {
      const q = String(search).trim().toLowerCase();
      data = { ...data, data: (Array.isArray(data?.data) ? data.data : []).filter((r) => String(r.name || "").toLowerCase().includes(q)) };
    }
  }

  const rows = Array.isArray(data?.data) ? data.data : [];
  const total = Number(data?.summary?.total_count);
  return {
    rows: edge === "campaigns" ? rows.map(mapCampaignRow) : rows,
    nextCursor: data?.paging?.cursors?.after || null,
    hasMore: Boolean(data?.paging?.next),
    total: Number.isFinite(total) ? total : null,
    limit: pageSize,
  };
}

export async function getCampaigns(rawAccountId, { status = "all", search = "", limit = 100, maxPages = 10 } = {}) {
  const id = metaAccountId(rawAccountId);
  if (!id) throw new MetaApiError("Invalid ad account id.", { type: "invalid_request" });
  const params = { fields: CAMPAIGN_FIELDS, limit };
  const statusValue = status && status !== "all"
    ? [String(status).toUpperCase()]
    : ["ACTIVE", "PAUSED", "ARCHIVED"];
  params.filtering = [{ field: "effective_status", operator: "IN", value: statusValue }];
  let rows;
  try {
    rows = await graphPaged(`${id}/campaigns`, params, { maxPages, key: id });
  } catch (err) {
    if (!isUnsupportedField(err)) throw err;
    rows = await graphPaged(`${id}/campaigns`, { ...params, fields: MINIMAL_CAMPAIGN_FIELDS }, { maxPages, key: id });
  }
  const q = String(search || "").trim().toLowerCase();
  return rows
    .filter((c) => !q || String(c.name || "").toLowerCase().includes(q))
    .map(mapCampaignRow);
}

export async function getAdSets(rawAccountId, { campaignId, status = "all", search = "", maxPages = 10 } = {}) {
  const id = metaAccountId(rawAccountId);
  if (!id) throw new MetaApiError("Invalid ad account id.", { type: "invalid_request" });
  const params = { fields: "id,name,status,effective_status,campaign_id,daily_budget,lifetime_budget,created_time", limit: 100 };
  if (campaignId) params.filtering = [{ field: "campaign.id", operator: "EQUAL", value: [String(campaignId)] }];
  const rows = await graphPaged(`${id}/adsets`, params, { maxPages, key: id });
  const q = String(search || "").trim().toLowerCase();
  return rows.filter((r) => !q || String(r.name || "").toLowerCase().includes(q));
}

export async function getAds(rawAccountId, { campaignId, adSetId, status = "all", search = "", maxPages = 10 } = {}) {
  const id = metaAccountId(rawAccountId);
  if (!id) throw new MetaApiError("Invalid ad account id.", { type: "invalid_request" });
  const params = { fields: "id,name,status,effective_status,campaign_id,adset_id,created_time", limit: 100 };
  const filters = [];
  if (campaignId) filters.push({ field: "campaign.id", operator: "EQUAL", value: [String(campaignId)] });
  if (adSetId) filters.push({ field: "adset.id", operator: "EQUAL", value: [String(adSetId)] });
  if (filters.length) params.filtering = filters;
  const rows = await graphPaged(`${id}/ads`, params, { maxPages, key: id });
  const q = String(search || "").trim().toLowerCase();
  return rows.filter((r) => !q || String(r.name || "").toLowerCase().includes(q));
}

const AD_PREVIEW_FIELDS = "id,name,status,effective_status,account_id,created_time,updated_time,preview_shareable_link,adset{id,name,campaign{id,name}},creative{id}";
const AD_PREVIEW_MINIMAL_FIELDS = "id,name,status,effective_status,account_id,created_time,adset_id,campaign_id,creative{id}";
const CREATIVE_PREVIEW_FIELDS = "id,name,actor_id,object_story_id,effective_object_story_id,effective_instagram_media_id,object_story_spec,image_url,thumbnail_url,instagram_permalink_url,instagram_user_id,object_url,link_url,call_to_action_type,title,body,link_description,image_hash,asset_feed_spec";
const CREATIVE_PREVIEW_MINIMAL_FIELDS = "id,name,actor_id,object_story_id,effective_object_story_id,effective_instagram_media_id,object_story_spec,image_url,thumbnail_url,instagram_permalink_url,instagram_user_id";

function parseMetaObject(value) {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function graphRequestWithFieldFallback(path, fields, fallbackFields, key) {
  try {
    return await graphRequest(path, { params: { fields }, key });
  } catch (error) {
    if (!isUnsupportedField(error)) throw error;
    return graphRequest(path, { params: { fields: fallbackFields }, key });
  }
}

function isOptionalPreviewFieldError(error) {
  return error?.type === "unsupported_field" || error?.type === "permission";
}

function isOptionalPreviewRequestError(error) {
  return isOptionalPreviewFieldError(error)
    || (error?.type === "api_error" && Number(error.status) >= 400 && Number(error.status) < 500);
}

export async function getAdPreviewData(rawAccountId, adId) {
  const accountId = metaAccountId(rawAccountId);
  if (!accountId || !/^\d+$/.test(String(adId || ""))) {
    throw new MetaApiError("A valid ad account and ad are required.", { type: "invalid_request", status: 400 });
  }

  const ad = await graphRequestWithFieldFallback(
    String(adId),
    AD_PREVIEW_FIELDS,
    AD_PREVIEW_MINIMAL_FIELDS,
    accountId
  );
  if (String(ad.account_id || "") !== accountId.replace(/^act_/, "")) {
    throw new MetaApiError("This ad does not belong to the selected ad account.", { type: "not_found", status: 404 });
  }

  const creativeId = ad.creative?.id;
  if (!creativeId) return { ad, creative: null, video: null, page: null, instagram: null, imageUrls: {} };

  const creative = await graphRequestWithFieldFallback(
    String(creativeId),
    CREATIVE_PREVIEW_FIELDS,
    CREATIVE_PREVIEW_MINIMAL_FIELDS,
    accountId
  );
  const spec = creative.object_story_spec || {};
  const assetFeedSpec = parseMetaObject(creative.asset_feed_spec);
  const hasStorySpec = Boolean(spec.link_data || spec.video_data || spec.photo_data || spec.template_data || spec.text_data);
  const pageId = spec.page_id || creative.actor_id;
  const instagramActorId = creative.instagram_user_id || spec.instagram_actor_id;
  const videoId = spec.video_data?.video_id;
  const storyId = creative.effective_object_story_id || creative.object_story_id;
  const instagramMediaId = creative.effective_instagram_media_id;
  const hashes = new Set([
    creative.image_hash,
    spec.link_data?.image_hash,
    ...(Array.isArray(spec.link_data?.child_attachments) ? spec.link_data.child_attachments.map((item) => item.image_hash) : []),
    ...(Array.isArray(assetFeedSpec.images) ? assetFeedSpec.images.map((item) => item.hash || item.image_hash) : []),
  ].filter(Boolean).map(String));

  const optionalRequests = [];
  const addOptionalRequest = (name, path, params) => {
    if (!path) return;
    optionalRequests.push({ name, path, params });
  };
  addOptionalRequest("video", videoId, { fields: "source,picture" });
  addOptionalRequest("page", pageId, { fields: "id,name,picture{url}" });
  addOptionalRequest("instagram", instagramActorId, { fields: "id,username,name,profile_picture_url" });
  if (hashes.size) {
    addOptionalRequest(`${accountId}/adimages`, `${accountId}/adimages`, {
      hashes: JSON.stringify([...hashes]),
      fields: "hash,url",
    });
  }
  if (storyId && !hasStorySpec) {
    addOptionalRequest("storyPost", storyId, {
      fields: "id,message,full_picture,permalink_url,attachments{media,target,url,subattachments}",
    });
  }
  addOptionalRequest("instagramMedia", instagramMediaId, {
    fields: "id,caption,media_type,media_url,permalink,thumbnail_url",
  });

  const optionalData = {};
  const unavailableOptional = [];
  if (optionalRequests.length) {
    const responses = await graphBatch(
      optionalRequests.map(({ path, params }) => ({ path, params })),
      { key: accountId }
    );
    for (let index = 0; index < optionalRequests.length; index++) {
      const { name } = optionalRequests[index];
      const result = responses[index];
      if (result?.ok) optionalData[name] = result.data;
      else if (isOptionalPreviewRequestError(result?.error)) unavailableOptional.push(name);
      else throw result?.error || new MetaApiError("An optional Meta preview request failed.", { type: "network" });
    }
  }

  const { video, page, instagram, storyPost, instagramMedia } = optionalData;
  const imageData = optionalData[`${accountId}/adimages`];
  const imageUrls = Object.fromEntries(
    (Array.isArray(imageData?.data) ? imageData.data : [])
      .filter((image) => image?.hash && image?.url)
      .map((image) => [String(image.hash), image.url])
  );

  return { ad, creative, video, storyPost, instagramMedia, page, instagram, imageUrls, unavailableOptional };
}

/* --------------------------- Insights ---------------------------------- */

function insightParams({ level = "account", fields, timeRange, breakdowns, timeIncrement, filtering, actionAttributionWindows }) {
  const params = {
    level,
    fields,
    limit: 500,
  };
  if (timeRange?.since && timeRange?.until) {
    params.time_range = { since: timeRange.since, until: timeRange.until };
  } else if (timeRange?.preset) {
    params.date_preset = timeRange.preset;
  }
  if (breakdowns) params.breakdowns = breakdowns;
  if (timeIncrement) params.time_increment = timeIncrement;
  if (Array.isArray(filtering) && filtering.length) params.filtering = filtering;
  if (actionAttributionWindows) params.action_attribution_windows = actionAttributionWindows;
  return params;
}

/**
 * Derive a hard page cap from the request shape instead of always walking the
 * maximum. A 30-day daily series is a single 500-row page; breakdowns are a
 * handful of rows. Object-level insight sets get a larger (but still bounded)
 * cap so accounts with thousands of campaigns are not truncated.
 */
function insightPageCap({ timeRange, level, breakdowns }) {
  if (breakdowns) return 1;
  if (level && level !== "account") return 4;
  if (timeRange?.since && timeRange?.until) {
    const days = Math.max(1, Math.round((Date.parse(timeRange.until) - Date.parse(timeRange.since)) / 86400000) + 1);
    return Math.min(12, Math.max(1, Math.ceil(days / 500)));
  }
  return 1;
}

export async function getInsights({ accountId, objectId, level = "account", fields, timeRange, breakdowns, timeIncrement, filtering, maxPages }) {
  const id = objectId || metaAccountId(accountId);
  if (!id) throw new MetaApiError("Invalid ad account id.", { type: "invalid_request" });
  const endpoint = objectId ? `${objectId}/insights` : `${id}/insights`;
  const pages = Math.max(1, Math.min(Number(maxPages) || insightPageCap({ timeRange, level, breakdowns }), insightPageCap({ timeRange, level, breakdowns })));
  const rows = await graphPaged(endpoint, insightParams({ level, fields, timeRange, breakdowns, timeIncrement, filtering }), {
    maxPages: pages,
    key: metaAccountId(accountId) || id,
  });
  return rows;
}

/** Fetch one breakdown at a time and return raw rows (no synthesized values). */
export async function getBreakdown({ accountId, type, timeRange, level = "account" }) {
  const fieldMap = {
    // `placement` is no longer a valid breakdown on current Graph versions;
    // `publisher_platform` is the supported equivalent used for "Where it ran".
    placement: "publisher_platform",
    platform: "publisher_platform",
    age: "age",
    gender: "gender",
    device: "device_platform",
    region: "region",
  };
  const breakdown = fieldMap[type];
  if (!breakdown) throw new MetaApiError("Unsupported breakdown.", { type: "invalid_request" });
  const id = metaAccountId(accountId);
  // Meta rejects the breakdown dimension when it is repeated in `fields`
  // ("(#100) ... is not valid for fields param"). It is returned automatically
  // in each insights row when `breakdowns` is supplied.
  const rows = await getInsights({
    accountId: id,
    level,
    fields: "spend,impressions,clicks,reach",
    timeRange,
    breakdowns: breakdown,
    maxPages: 5,
  });
  return rows.map((row) => ({
    key: row[breakdown] ?? "unknown",
    spend: Number(row.spend || 0),
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    reach: Number(row.reach || 0),
  }));
}

/* --------------------------- Campaign control -------------------------- */

export { verifyCampaignAccountMatch };

export async function updateCampaignStatus(campaignId, status, expectedAccountId = null) {
  const next = String(status || "").toUpperCase();
  if (!["ACTIVE", "PAUSED"].includes(next)) {
    throw new MetaApiError("Only ACTIVE and PAUSED are supported campaign states.", { type: "invalid_request" });
  }
  const id = String(campaignId || "").replace(/[^\d]/g, "");
  if (!id) throw new MetaApiError("Invalid campaign id.", { type: "invalid_request" });
  if (expectedAccountId) {
    const meta = await graphRequest(id, { params: { fields: "account_id" }, key: id });
    if (!verifyCampaignAccountMatch(meta?.account_id, expectedAccountId)) {
      throw new MetaApiError("Campaign does not belong to the selected ad account.", {
        status: 403,
        type: "forbidden",
      });
    }
  }
  const data = await graphRequest(id, { method: "POST", body: { status: next }, key: id });
  return { id: data.id || id, status: data.status || next, success: data.success !== false };
}
