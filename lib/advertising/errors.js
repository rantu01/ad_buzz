// Meta API error normalization and in-process rate limiting.
// No secret material is ever included in an error message.

export class MetaApiError extends Error {
  constructor(message, { code, status, type = "unknown" } = {}) {
    super(String(message || "Meta API error").slice(0, 500));
    this.name = "MetaApiError";
    this.code = code ?? null;
    this.status = status ?? null;
    this.type = type;
  }
}

const backoffState = new Map(); // key -> timestamp (ms)

export function getBackoffRemaining(key = "meta") {
  const until = backoffState.get(key) || 0;
  return Math.max(0, until - Date.now());
}

export function noteRateLimit(key = "meta", retryAfterMs = 60000) {
  const delay = Math.min(Math.max(Number(retryAfterMs) || 60000, 1000), 30 * 60 * 1000);
  backoffState.set(key, Date.now() + delay);
}

export function noteUsage(headers, key = "meta") {
  try {
    const raw = headers?.get?.("x-app-usage") || headers?.get?.("x-ad-account-usage");
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const pct = Math.max(
      Number(parsed.call_count || 0),
      Number(parsed.total_cputime || 0),
      Number(parsed.total_time || 0)
    );
    if (pct >= 90) noteRateLimit(key, 10 * 60 * 1000);
    else if (pct >= 75) noteRateLimit(key, 2 * 60 * 1000);
  } catch {
    // Usage headers are best-effort.
  }
}

export function classifyMetaError(data, status) {
  const code = data?.error?.code ?? data?.code ?? null;
  const subcode = data?.error?.error_subcode;
  const type = String(data?.error?.type || "").toLowerCase();
  const message = String(data?.error?.message || "Meta API request failed");

  if (status === 401 || code === 190 || /token.*expired|session.*expired/i.test(message)) {
    return new MetaApiError("Meta access token is invalid or expired. Please reconnect.", { code, status, type: "token_expired" });
  }
  if (status === 403 || code === 200 || /permission|not authorized|requires.*permission/i.test(message)) {
    return new MetaApiError("Missing Meta permission or access for this resource.", { code, status, type: "permission" });
  }
  if (status === 429 || code === 613 || code === 80004 || /rate limit|throttl|too many calls/i.test(message)) {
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
