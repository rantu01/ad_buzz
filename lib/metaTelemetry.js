export function sanitizeAccountTelemetryKey(metaAccountId) {
  const digits = String(metaAccountId || "").replace(/^act_/i, "").replace(/[^\d]/g, "");
  return digits ? `act_${digits}` : "";
}

export function createMetaTelemetryStore() {
  return {
    totalCalls: 0,
    errorCalls: 0,
    rateLimitCalls: 0,
    lastEndpoint: null,
    lastCallAt: null,
    lastFlushAt: 0,
    pendingTotal: 0,
    pendingErrors: 0,
    pendingRateLimits: 0,
    pendingAccounts: {}, // metaAccountId -> { calls, errors, rateLimits, lastEndpoint, lastCallAt }
    sessionAccounts: {}, // live process-level per-account summary
  };
}

export function recordTelemetryEvent(store, { endpoint = "", metaAccountId = "", ok = true, rateLimited = false, now = Date.now() } = {}) {
  const cleanEndpoint = String(endpoint || "").split("?")[0].slice(0, 120);
  const accountKey = sanitizeAccountTelemetryKey(metaAccountId);
  const isoNow = new Date(now).toISOString();

  store.totalCalls += 1;
  store.pendingTotal += 1;
  if (!ok) {
    store.errorCalls += 1;
    store.pendingErrors += 1;
  }
  if (rateLimited) {
    store.rateLimitCalls += 1;
    store.pendingRateLimits += 1;
  }
  store.lastEndpoint = cleanEndpoint;
  store.lastCallAt = isoNow;

  if (accountKey) {
    for (const map of [store.pendingAccounts, store.sessionAccounts]) {
      const entry = (map[accountKey] ||= {
        calls: 0,
        errors: 0,
        rateLimits: 0,
        lastEndpoint: null,
        lastCallAt: null,
      });
      entry.calls += 1;
      if (!ok) entry.errors += 1;
      if (rateLimited) entry.rateLimits += 1;
      entry.lastEndpoint = cleanEndpoint;
      entry.lastCallAt = isoNow;
    }
  }

  return { accountKey, cleanEndpoint, isoNow };
}

export function mergeTelemetrySnapshot(store, stored = null) {
  const accounts = {};
  for (const [acctId, stats] of Object.entries(stored?.accounts || {})) {
    accounts[acctId] = { ...stats };
  }
  for (const [acctId, stats] of Object.entries(store.pendingAccounts || {})) {
    const prev = accounts[acctId] || { calls: 0, errors: 0, rateLimits: 0 };
    accounts[acctId] = {
      calls: (prev.calls || 0) + stats.calls,
      errors: (prev.errors || 0) + stats.errors,
      rateLimits: (prev.rateLimits || 0) + stats.rateLimits,
      lastEndpoint: stats.lastEndpoint || prev.lastEndpoint || null,
      lastCallAt: stats.lastCallAt || prev.lastCallAt || null,
    };
  }
  return {
    totalCalls: (stored?.totalCalls || 0) + (store.pendingTotal || 0),
    errorCalls: (stored?.errorCalls || 0) + (store.pendingErrors || 0),
    rateLimitCalls: (stored?.rateLimitCalls || 0) + (store.pendingRateLimits || 0),
    lastEndpoint: store.lastEndpoint || stored?.lastEndpoint || null,
    lastCallAt: store.lastCallAt || stored?.lastCallAt || null,
    accounts,
  };
}
