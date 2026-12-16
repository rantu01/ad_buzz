import clientPromise from "./mongodb";
import {
  FINGERPRINT_FIELDS,
  fingerprintMetaAccount,
  diffMetaAccount,
  parseUsageHeader,
  usagePct,
  extractRegainAccessMs,
  backoffDelayMs,
  isRateLimitError,
  runWithReschedule,
} from "./syncMath";

// Re-export pure helpers so existing import sites (`./metaSyncState`) keep
// working unchanged; tests import them from `./syncMath` directly.
export {
  FINGERPRINT_FIELDS,
  fingerprintMetaAccount,
  diffMetaAccount,
  parseUsageHeader,
  usagePct,
  extractRegainAccessMs,
  backoffDelayMs,
  isRateLimitError,
  runWithReschedule,
};

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";
const BACKOFF_READ_CACHE_MS = 2000;
const backoffCache = (globalThis.__adBuzzMetaBackoffCache ||= new Map());

function setLocalBackoffCache(key, backoffUntilMs) {
  backoffCache.set(key, { backoffUntilMs: Number(backoffUntilMs) || 0, fetchedAt: Date.now() });
}

export async function getSyncState(key = "bm_ad_accounts") {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  return db.collection("metaSyncState").findOne({ _id: key });
}

export async function setSyncState(key, patch) {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  await db.collection("metaSyncState").updateOne(
    { _id: key },
    { $set: { ...patch, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true }
  );
}

// ---- Rate-limit tracking -----------------------------------------------
// Meta returns usage in `x-app-usage`, `x-ad-account-usage`, and
// `x-business-use-case-usage` (JSON, 0-100 scale) and error codes 4 / 17 /
// 32 / 613 / 80000-series on throttling. We store the last seen usage and a
// shared backoff-until timestamp in metaSyncState so every sync & advertising
// path honors the same cooldown across processes and bundles.

export async function recordRateUsage(headers, key = "bm_ad_accounts") {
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
    const patch = {
      lastAppUsage: appUsage,
      lastAdAccountUsage: acctUsage,
      lastBusinessUseCaseUsage: bucUsage,
      lastUsagePct: pct,
    };
    // Pre-emptive backoff when Meta reports >=75% usage or explicit regain time.
    if (pct >= 75 || regainMs > 0) {
      const backoffMs = Math.max(regainMs, pct >= 90 ? 10 * 60 * 1000 : pct >= 75 ? 2 * 60 * 1000 : 0);
      if (backoffMs > 0) {
        const untilMs = Date.now() + backoffMs;
        patch.backoffUntil = new Date(untilMs);
        setLocalBackoffCache(key, untilMs);
        console.warn(`[meta-sync] High Meta API usage (${pct}%). Backing off for ${Math.ceil(backoffMs / 1000)}s.`);
      }
    }
    await setSyncState(key, patch);
    return pct;
  } catch {
    return 0;
  }
}

export async function recordRateLimitHit(key = "bm_ad_accounts", retryAfterMs = 120000) {
  const delay = Math.min(Math.max(Number(retryAfterMs) || 120000, 60000), 30 * 60 * 1000);
  const untilMs = Date.now() + delay;
  setLocalBackoffCache(key, untilMs);
  await setSyncState(key, {
    backoffUntil: new Date(untilMs),
    lastRateLimitAt: new Date(),
  });
  console.warn(`[meta-sync] Rate limit hit. Backing off for ${Math.round(delay / 1000)}s.`);
}

export async function getBackoffRemainingMs(key = "bm_ad_accounts") {
  const cached = backoffCache.get(key);
  if (cached) {
    const localRemaining = Math.max(0, cached.backoffUntilMs - Date.now());
    if (localRemaining > 0) return localRemaining;
    if (Date.now() - cached.fetchedAt < BACKOFF_READ_CACHE_MS) return 0;
  }
  const state = await getSyncState(key);
  const untilMs = state?.backoffUntil ? new Date(state.backoffUntil).getTime() : 0;
  setLocalBackoffCache(key, untilMs);
  return Math.max(0, untilMs - Date.now());
}

// ---- Webhook event dedupe (idempotent processing) -----------------------

export async function isDuplicateWebhookEvent(dedupeKey, ttlHours = 24) {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  try {
    await db.collection("webhookEvents").insertOne({
      _id: dedupeKey,
      receivedAt: new Date(),
      expiresAt: new Date(Date.now() + ttlHours * 3600 * 1000),
    });
    return false;
  } catch (err) {
    if (err?.code === 11000) return true;
    throw err;
  }
}

export async function removeWebhookEvents(dedupeKeys) {
  if (!Array.isArray(dedupeKeys) || dedupeKeys.length === 0) return;
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  await db.collection("webhookEvents").deleteMany({ _id: { $in: dedupeKeys } });
}

// ---- Prepaid fields capability cache -----------------------------------
// Avoids repeating a 2x failing request cycle on tokens without MANAGE task
// permissions (where `funding_source_details` fails every BM/account sync).

const CAPABILITIES_KEY = "meta_capabilities";
const CAPABILITIES_READ_CACHE_MS = 60 * 1000;
const PREPAID_UNSUPPORTED_TTL_MS = 24 * 60 * 60 * 1000;
const capabilityCache = (globalThis.__adBuzzMetaCapabilityCache ||= { unsupportedUntilMs: 0, fetchedAt: 0 });

export async function isPrepaidFieldsUnsupported() {
  const now = Date.now();
  if (capabilityCache.unsupportedUntilMs > now) return true;
  if (now - capabilityCache.fetchedAt < CAPABILITIES_READ_CACHE_MS) return false;
  if (!process.env.MONGODB_URI) {
    capabilityCache.fetchedAt = now;
    return false;
  }
  try {
    const doc = await getSyncState(CAPABILITIES_KEY);
    const untilMs = doc?.prepaidUnsupportedUntil ? new Date(doc.prepaidUnsupportedUntil).getTime() : 0;
    capabilityCache.unsupportedUntilMs = untilMs;
    capabilityCache.fetchedAt = now;
    return untilMs > now;
  } catch {
    return false;
  }
}

export async function markPrepaidFieldsUnsupported(reason = "") {
  const untilMs = Date.now() + PREPAID_UNSUPPORTED_TTL_MS;
  capabilityCache.unsupportedUntilMs = untilMs;
  capabilityCache.fetchedAt = Date.now();
  if (!process.env.MONGODB_URI) return;
  await setSyncState(CAPABILITIES_KEY, {
    prepaidUnsupportedUntil: new Date(untilMs),
    prepaidUnsupportedReason: String(reason || "").slice(0, 200),
  }).catch(() => {});
}

export async function clearPrepaidCapabilities() {
  capabilityCache.unsupportedUntilMs = 0;
  capabilityCache.fetchedAt = 0;
  if (!process.env.MONGODB_URI) return;
  await setSyncState(CAPABILITIES_KEY, {
    prepaidUnsupportedUntil: null,
    prepaidUnsupportedReason: null,
  }).catch(() => {});
}

// ---- Lightweight Meta API call telemetry -------------------------------
// Never stores access tokens or PII; tracks volume and error/throttle counts.

const TELEMETRY_KEY = "meta_telemetry";
const TELEMETRY_FLUSH_INTERVAL_MS = 15 * 1000;
const telemetryMem = (globalThis.__adBuzzMetaTelemetry ||= {
  totalCalls: 0,
  errorCalls: 0,
  rateLimitCalls: 0,
  lastEndpoint: null,
  lastCallAt: null,
  lastFlushAt: 0,
  pendingTotal: 0,
  pendingErrors: 0,
  pendingRateLimits: 0,
});

export function recordMetaApiTelemetry({ endpoint = "", ok = true, rateLimited = false } = {}) {
  const now = Date.now();
  telemetryMem.totalCalls += 1;
  telemetryMem.pendingTotal += 1;
  if (!ok) {
    telemetryMem.errorCalls += 1;
    telemetryMem.pendingErrors += 1;
  }
  if (rateLimited) {
    telemetryMem.rateLimitCalls += 1;
    telemetryMem.pendingRateLimits += 1;
  }
  telemetryMem.lastEndpoint = String(endpoint || "").split("?")[0].slice(0, 120);
  telemetryMem.lastCallAt = new Date(now).toISOString();

  if (!process.env.MONGODB_URI) return;
  if (now - telemetryMem.lastFlushAt < TELEMETRY_FLUSH_INTERVAL_MS && telemetryMem.pendingTotal < 10) return;

  const incTotal = telemetryMem.pendingTotal;
  const incErrors = telemetryMem.pendingErrors;
  const incRate = telemetryMem.pendingRateLimits;
  telemetryMem.pendingTotal = 0;
  telemetryMem.pendingErrors = 0;
  telemetryMem.pendingRateLimits = 0;
  telemetryMem.lastFlushAt = now;

  void clientPromise
    .then((client) =>
      client.db(DB_NAME).collection("metaSyncState").updateOne(
        { _id: TELEMETRY_KEY },
        {
          $inc: { totalCalls: incTotal, errorCalls: incErrors, rateLimitCalls: incRate },
          $set: {
            lastEndpoint: telemetryMem.lastEndpoint,
            lastCallAt: new Date(now),
            updatedAt: new Date(now),
          },
          $setOnInsert: { createdAt: new Date(now) },
        },
        { upsert: true }
      )
    )
    .catch(() => {});
}

export async function getMetaApiTelemetry() {
  let stored = null;
  if (process.env.MONGODB_URI) {
    stored = await getSyncState(TELEMETRY_KEY).catch(() => null);
  }
  return {
    totalCalls: (stored?.totalCalls || 0) + telemetryMem.pendingTotal,
    errorCalls: (stored?.errorCalls || 0) + telemetryMem.pendingErrors,
    rateLimitCalls: (stored?.rateLimitCalls || 0) + telemetryMem.pendingRateLimits,
    lastEndpoint: telemetryMem.lastEndpoint || stored?.lastEndpoint || null,
    lastCallAt: telemetryMem.lastCallAt || stored?.lastCallAt || null,
  };
}
