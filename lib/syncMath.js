import { createHash } from "crypto";

// Pure, dependency-free sync math (no DB, no network). Imported by
// lib/metaSyncState.js (which re-exports them, preserving existing contracts)
// and directly by tests.

// Fields that participate in change detection. Keep in sync with
// fetchPaginated mapping in metaApiService.js.
export const FINGERPRINT_FIELDS = [
  "name",
  "accountStatus",
  "currency",
  "balance",
  "spendCap",
  "amountSpent",
  "disableReason",
  "prepaidBalance",
  "isPrepayAccount",
];

export function latestSyncTimestamp(...timestamps) {
  let latest = null;
  let latestMs = -Infinity;
  for (const timestamp of timestamps) {
    if (timestamp === null || timestamp === undefined || timestamp === "") continue;
    const time = new Date(timestamp).getTime();
    if (Number.isFinite(time) && time > latestMs) {
      latest = timestamp;
      latestMs = time;
    }
  }
  return latest;
}

export function fingerprintMetaAccount(acc) {
  const normalized = {};
  for (const f of FINGERPRINT_FIELDS) {
    let v = acc?.[f];
    if (typeof v === "number") v = Math.round(v * 100) / 100;
    if (v === undefined) v = null;
    normalized[f] = v;
  }
  return createHash("sha256")
    .update(JSON.stringify(normalized))
    .digest("hex")
    .slice(0, 32);
}

export function diffMetaAccount(oldDoc, incoming) {
  const changes = {};
  for (const f of FINGERPRINT_FIELDS) {
    const oldV = oldDoc?.[f] ?? null;
    let newV = incoming?.[f] ?? null;
    // An unreadable Funds sync (null) is not a change when we already hold
    // a real balance — keeps good data from churning or being overwritten.
    if (f === "prepaidBalance" && typeof oldV === "number" && newV == null) continue;
    if (typeof oldV === "number" && typeof newV === "number") {
      if (Math.abs(oldV - newV) < 0.001) continue;
      changes[f] = newV;
      continue;
    }
    if (oldV !== newV) changes[f] = newV;
  }
  return changes;
}

// ---- Rate-limit helpers -----------------------------------------------
// Meta returns usage in `x-app-usage`, `x-ad-account-usage`, and
// `x-business-use-case-usage` (0-100 scale) and error codes 4, 17, 32, 613,
// and 80000-80006 on throttling.

const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80000, 80001, 80002, 80003, 80004, 80005, 80006]);

export function parseUsageHeader(value) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function usagePct(usage) {
  if (!usage) return 0;
  if (Array.isArray(usage)) {
    return usage.reduce((max, item) => Math.max(max, usagePct(item)), 0);
  }
  if (typeof usage === "object") {
    const direct = [usage.call_count, usage.total_cputime, usage.total_time]
      .map(Number)
      .filter((n) => Number.isFinite(n));
    let max = direct.length ? Math.max(...direct) : 0;
    // x-business-use-case-usage maps business/app IDs to arrays of bucket objects.
    for (const [key, val] of Object.entries(usage)) {
      if (key === "call_count" || key === "total_cputime" || key === "total_time") continue;
      if (val && typeof val === "object") {
        max = Math.max(max, usagePct(val));
      }
    }
    return max;
  }
  return 0;
}

export function extractRegainAccessMs(usage) {
  if (!usage || typeof usage !== "object") return 0;
  if (Array.isArray(usage)) {
    return usage.reduce((max, item) => Math.max(max, extractRegainAccessMs(item)), 0);
  }
  let maxSec = Number(usage.estimated_time_to_regain_access || 0);
  if (!Number.isFinite(maxSec)) maxSec = 0;
  for (const val of Object.values(usage)) {
    if (val && typeof val === "object") {
      maxSec = Math.max(maxSec, extractRegainAccessMs(val) / 1000);
    }
  }
  return maxSec > 0 ? Math.min(maxSec * 1000, 30 * 60 * 1000) : 0;
}

export function backoffDelayMs(attempt) {
  // 30s, 60s, 120s, 240s ... capped at 10 min, plus small jitter.
  const base = 30000 * Math.pow(2, Math.min(Math.max(attempt, 0), 5));
  return Math.min(base, 10 * 60 * 1000) + Math.random() * 5000;
}

export function isRateLimitError(err) {
  const msg = String(err?.message || "");
  const code = Number(err?.code ?? err?.metaCode);
  return (
    err?.code === "META_BACKOFF" ||
    err?.type === "rate_limit" ||
    err?.httpStatus === 429 ||
    err?.status === 429 ||
    (Number.isFinite(code) && RATE_LIMIT_CODES.has(code)) ||
    /rate limit|throttl|too many calls|request limit|application request limit|user request limit|code["'\s:]+(4|17|32|613|80004)/i.test(msg)
  );
}

// Runs an async pass and invokes its completion callback even if it throws.
// The original error still propagates to the caller.
export async function runWithReschedule(passFn, reschedule) {
  try {
    return await passFn();
  } finally {
    reschedule();
  }
}

export function consumeRateWindowSlot(timestamps, limit = 60, now = Date.now(), windowMs = 60000) {
  const safeLimit = Math.max(1, Math.floor(Number(limit) || 60));
  const cutoff = now - windowMs;
  const recent = Array.isArray(timestamps) ? timestamps.filter((t) => t > cutoff) : [];
  if (recent.length >= safeLimit) {
    const oldest = recent[0];
    return {
      allowed: false,
      timestamps: recent,
      remaining: 0,
      retryAfterMs: Math.max(1000, oldest + windowMs - now),
    };
  }
  recent.push(now);
  return {
    allowed: true,
    timestamps: recent,
    remaining: Math.max(0, safeLimit - recent.length),
    retryAfterMs: 0,
  };
}

export function stripAccessTokenFromUrl(rawUrl) {
  if (!rawUrl) return rawUrl;
  try {
    const u = new URL(String(rawUrl));
    u.searchParams.delete("access_token");
    return u.toString();
  } catch {
    return String(rawUrl).replace(/([?&])access_token=[^&]*&?/gi, "$1").replace(/[?&]$/, "");
  }
}

export function verifyCampaignAccountMatch(campaignAccountId, expectedAccountId) {
  if (!expectedAccountId) return true;
  const expectedDigits = String(expectedAccountId).replace(/^act_/i, "").replace(/[^\d]/g, "");
  const actualDigits = String(campaignAccountId || "").replace(/^act_/i, "").replace(/[^\d]/g, "");
  return Boolean(expectedDigits && actualDigits && expectedDigits === actualDigits);
}
