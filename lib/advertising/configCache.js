import { getAdvertisingSettings } from "./models.js";
import { getCacheTtlMs } from "./constants.js";
import { consumeRateWindowSlot } from "../syncMath.js";

const CONFIG_CACHE_TTL_MS = 30 * 1000;
const cfgCache = (globalThis.__adBuzzAdvConfigCache ||= { doc: null, at: 0 });
const rateWindow = (globalThis.__adBuzzMetaMinuteWindow ||= { timestamps: [] });

export function invalidateAdvertisingConfigCache() {
  cfgCache.doc = null;
  cfgCache.at = 0;
}

export async function getAdvertisingConfigCached() {
  const now = Date.now();
  if (now - cfgCache.at < CONFIG_CACHE_TTL_MS && cfgCache.doc !== undefined) {
    return cfgCache.doc;
  }
  if (!process.env.MONGODB_URI) {
    cfgCache.doc = null;
    cfgCache.at = now;
    return null;
  }
  try {
    const doc = await getAdvertisingSettings();
    cfgCache.doc = doc || null;
    cfgCache.at = now;
    return cfgCache.doc;
  } catch {
    return cfgCache.doc || null;
  }
}

export async function getConfiguredCacheTtlMs() {
  const doc = await getAdvertisingConfigCached();
  const minutes = Number(doc?.cacheTtlMinutes);
  if (Number.isFinite(minutes) && minutes > 0) {
    return Math.min(Math.max(minutes, 1), 10080) * 60 * 1000;
  }
  return getCacheTtlMs();
}

export async function getConfiguredRequestsPerMinute() {
  const doc = await getAdvertisingConfigCached();
  const raw = Number(doc?.maxRequestsPerMinute);
  if (Number.isFinite(raw) && raw > 0) {
    return Math.min(Math.max(Math.floor(raw), 1), 1000);
  }
  return 60;
}

export async function consumeMetaRateBudget() {
  const limit = await getConfiguredRequestsPerMinute();
  const res = consumeRateWindowSlot(rateWindow.timestamps, limit, Date.now(), 60000);
  rateWindow.timestamps = res.timestamps;
  return { ...res, limit };
}
