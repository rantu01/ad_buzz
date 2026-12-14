// Meta API error normalization and shared rate limiting.
// No secret material is ever included in an error message.

import { parseUsageHeader, usagePct, extractRegainAccessMs, isRateLimitError } from "../syncMath.js";

export class MetaApiError extends Error {
  constructor(message, { code, status, type = "unknown" } = {}) {
    super(String(message || "Meta API error").slice(0, 500));
    this.name = "MetaApiError";
    this.code = code ?? null;
    this.status = status ?? null;
    this.type = type;
  }
}

const GLOBAL_BACKOFF_KEY = "bm_ad_accounts";
const backoffState = (globalThis.__adBuzzAdvBackoffState ||= new Map()); // key -> timestamp (ms)

export function getBackoffRemaining(key = "meta") {
  const now = Date.now();
  const specific = backoffState.get(key) || 0;
  const globalUntil = backoffState.get(GLOBAL_BACKOFF_KEY) || 0;
  return Math.max(0, Math.max(specific, globalUntil) - now);
}

export function noteRateLimit(key = "meta", retryAfterMs = 120000) {
  const delay = Math.min(Math.max(Number(retryAfterMs) || 120000, 1000), 30 * 60 * 1000);
  const until = Date.now() + delay;
  backoffState.set(key, until);
  backoffState.set(GLOBAL_BACKOFF_KEY, Math.max(backoffState.get(GLOBAL_BACKOFF_KEY) || 0, until));
}

export function noteUsage(headers, key = "meta") {
  try {
    const appUsage = parseUsageHeader(headers?.get?.("x-app-usage"));
    const acctUsage = parseUsageHeader(headers?.get?.("x-ad-account-usage"));
    const bucUsage = parseUsageHeader(headers?.get?.("x-business-use-case-usage"));
    const pct = Math.max(usagePct(appUsage), usagePct(acctUsage), usagePct(bucUsage));
    const regainMs = Math.max(
      extractRegainAccessMs(appUsage),
      extractRegainAccessMs(acctUsage),
      extractRegainAccessMs(bucUsage)
    );
    if (regainMs > 0) {
      noteRateLimit(key, regainMs);
    } else if (pct >= 90) {
      noteRateLimit(key, 10 * 60 * 1000);
    } else if (pct >= 75) {
      noteRateLimit(key, 2 * 60 * 1000);
    }
    return pct;
  } catch {
    // Usage headers are best-effort.
    return 0;
  }
}

async function getMetaSyncStateModule() {
  if (!process.env.MONGODB_URI) return null;
  try {
    return await import("../metaSyncState.js");
  } catch {
    return null;
  }
}

export async function getSharedBackoffRemaining(key = "meta") {
  const memRemaining = getBackoffRemaining(key);
  if (memRemaining > 0) return memRemaining;
  const mod = await getMetaSyncStateModule();
  if (!mod) return 0;
  try {
    const [globalMs, keyMs] = await Promise.all([
      mod.getBackoffRemainingMs(GLOBAL_BACKOFF_KEY),
      key && key !== GLOBAL_BACKOFF_KEY && key !== "meta" ? mod.getBackoffRemainingMs(key) : Promise.resolve(0),
    ]);
    return Math.max(globalMs || 0, keyMs || 0);
  } catch {
    return memRemaining;
  }
}

export async function recordSharedUsage(headers, key = "meta") {
  const pct = noteUsage(headers, key);
  const mod = await getMetaSyncStateModule();
  if (!mod) return pct;
  try {
    await mod.recordRateUsage(headers, GLOBAL_BACKOFF_KEY);
  } catch {
    // best-effort DB sync
  }
  return pct;
}

export async function recordSharedRateLimit(key = "meta", retryAfterMs = 120000, { isGlobal = true } = {}) {
  noteRateLimit(key, retryAfterMs);
  const mod = await getMetaSyncStateModule();
  if (!mod) return;
  try {
    await mod.recordRateLimitHit(isGlobal ? GLOBAL_BACKOFF_KEY : key, retryAfterMs);
  } catch {
    // best-effort DB sync
  }
}

export function classifyMetaError(data, status) {
  const code = data?.error?.code ?? data?.code ?? null;
  const subcode = data?.error?.error_subcode;
  const message = String(data?.error?.message || "Meta API request failed");

  if (status === 401 || code === 190 || /token.*expired|session.*expired/i.test(message)) {
    return new MetaApiError("Meta access token is invalid or expired. Please reconnect.", { code, status, type: "token_expired" });
  }
  if (status === 403 || code === 200 || /permission|not authorized|requires.*permission/i.test(message)) {
    return new MetaApiError("Missing Meta permission or access for this resource.", { code, status, type: "permission" });
  }
  if (isRateLimitError({ code, status, message })) {
    return new MetaApiError("Meta API rate limit reached. Please try again shortly.", { code, status, type: "rate_limit" });
  }
  if (/unknown field|invalid field|(#100)/i.test(message)) {
    return new MetaApiError(`Meta field unavailable for this account: ${message}`, { code, status, type: "unsupported_field" });
  }
  return new MetaApiError(message, { code: code ?? subcode ?? null, status, type: "api_error" });
}

export function toPublicError(error) {
  if (error instanceof MetaApiError) return { message: error.message, type: error.type, code: error.code };
  const message = String(error?.message || "Unable to complete the request.");
  // Never leak URLs with access_token query parameters.
  const safe = message.replace(/https?:\/\/\S+/g, "Meta API endpoint");
  return { message: safe.slice(0, 500), type: "internal", code: null };
}
