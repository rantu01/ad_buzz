// Small TTL cache for Meta responses. Stored in the NEW isolated
// `adAdvertisingCache` collection. Every response produced through this
// helper is explicitly labelled `source: "cache" | "live"` so the UI can
// distinguish cached data from a live Meta API read.

import { getCachedEntry, setCachedEntry } from "./models";
import { getConfiguredCacheTtlMs } from "./configCache";

const inFlight = new Map();

export async function getCachedOrFetch(key, fetcher, { refresh = false, ttlMs } = {}) {
  const ttl = Number(ttlMs) > 0 ? Number(ttlMs) : await getConfiguredCacheTtlMs();

  if (!refresh) {
    const hit = await getCachedEntry(key).catch(() => null);
    if (hit?.payload && hit.expiresAt && new Date(hit.expiresAt).getTime() > Date.now()) {
      return {
        data: hit.payload,
        source: "cache",
        fetchedAt: hit.fetchedAt || hit.createdAt || null,
        expiresAt: hit.expiresAt,
      };
    }
  }

  let pending = inFlight.get(key);
  if (!pending) {
    pending = (async () => {
      // Live fetch. No cache is written on failure, so a failed refresh never
      // overwrites a previously good cached payload.
      const data = await fetcher();
      await setCachedEntry(key, data, ttl).catch(() => null);
      return { data, source: "live", fetchedAt: new Date(), expiresAt: new Date(Date.now() + ttl) };
    })();
    inFlight.set(key, pending);
  }

  try {
    return await pending;
  } finally {
    if (inFlight.get(key) === pending) inFlight.delete(key);
  }
}
