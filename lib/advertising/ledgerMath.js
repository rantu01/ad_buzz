// Pure date-window and aggregation helpers for the advertising daily ledger.
// No database access or Next.js path aliases so node --test can exercise them directly.

import { normalizeAccountId } from "./constants.js";
import { isoDate, addDays } from "./dateRange.js";

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function money(value) {
  return Math.round(num(value) * 100) / 100;
}

/**
 * Window covered by the daily ledger: earliest of Jan 1 (this_year),
 * 90 days ago (last_90d), or 1st of previous month (last_month) through today.
 */
export function getLedgerWindow(now = new Date()) {
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const until = isoDate(d);
  const candidates = [
    `${y}-01-01`,
    isoDate(addDays(d, -89)),
    isoDate(new Date(Date.UTC(y, m - 1, 1))),
  ].filter(Boolean).sort();
  return { since: candidates[0] || until, until };
}

export function isRangeCoveredByLedger(ledger, range) {
  if (!ledger?.accounts || !ledger.coveredSince || !ledger.coveredUntil || !range?.since || !range?.until) {
    return false;
  }
  return range.since >= ledger.coveredSince && range.until <= ledger.coveredUntil;
}

/**
 * When UTC midnight rolls over before the next scheduled sync, ranges ending
 * today (other than `today` itself) can still render immediately from the
 * existing ledger while background sync fetches the new day.
 */
export function canServeLedgerForRange(ledger, range, now = new Date()) {
  if (isRangeCoveredByLedger(ledger, range)) return true;
  if (!ledger?.accounts || !ledger.coveredSince || !ledger.coveredUntil || !range?.since || !range?.until) {
    return false;
  }
  if (range.key === "today") return false;
  const minCoveredUntil = isoDate(addDays(now, -3));
  return range.since >= ledger.coveredSince
    && range.since <= ledger.coveredUntil
    && ledger.coveredUntil >= minCoveredUntil;
}

/**
 * Pure aggregation: compute spend, per-account spends, platform shares, and
 * campaign totals for `[range.since, range.until]` from a daily ledger.
 */
export function aggregateLedgerForAccounts(ledger, accounts, range) {
  const accountSpends = new Map();
  const platformMap = new Map();
  const missingIds = [];
  let totalSpend = 0;
  let totalCampaigns = 0;
  let campaignAccountsQueried = 0;
  let campaignAccountsUnavailable = 0;
  let hasCampaignCount = false;

  const since = range?.since || "";
  const until = range?.until || "";
  const map = ledger?.accounts || {};

  for (const acc of accounts || []) {
    const id = normalizeAccountId(acc?.metaAccountId);
    if (!id) continue;
    const entry = map[id];
    if (!entry) {
      missingIds.push(id);
      campaignAccountsQueried++;
      campaignAccountsUnavailable++;
      continue;
    }

    campaignAccountsQueried++;
    if (entry.c != null && Number.isFinite(Number(entry.c))) {
      totalCampaigns += Number(entry.c);
      hasCampaignCount = true;
    } else {
      campaignAccountsUnavailable++;
    }

    let accSpend = 0;
    if (entry.d) {
      for (const [date, val] of Object.entries(entry.d)) {
        if (date >= since && date <= until) accSpend += num(val);
      }
    }
    accSpend = money(accSpend);
    accountSpends.set(id, accSpend);
    totalSpend += accSpend;

    if (entry.p) {
      for (const [date, plats] of Object.entries(entry.p)) {
        if (date < since || date > until || !plats) continue;
        for (const [platKey, val] of Object.entries(plats)) {
          platformMap.set(platKey, (platformMap.get(platKey) || 0) + num(val));
        }
      }
    }
  }

  const roundedTotalSpend = money(totalSpend);
  const platforms = [...platformMap.entries()]
    .map(([key, spend]) => ({
      key,
      spend: money(spend),
      pct: roundedTotalSpend > 0 ? money((spend / roundedTotalSpend) * 100) : 0,
    }))
    .sort((a, b) => b.spend - a.spend);

  return {
    totalSpend: roundedTotalSpend,
    accountSpends,
    platforms,
    totalCampaigns: hasCampaignCount ? totalCampaigns : null,
    campaignAccountsQueried,
    campaignAccountsUnavailable,
    missingIds,
  };
}

/** Merge newly fetched daily + campaign slices into an existing ledger cleanly. */
export function mergeIncrementalLedgerData(prevLedger, { since, until, updates }) {
  const prevAccounts = prevLedger?.accounts || {};
  const nextAccounts = { ...prevAccounts };

  for (const [id, patch] of Object.entries(updates || {})) {
    const existing = prevAccounts[id] || { d: {}, p: {}, c: null, u: false };
    const nextD = {};
    const nextP = {};
    if (existing.d) {
      for (const [date, val] of Object.entries(existing.d)) {
        if (date < since || date > until) nextD[date] = val;
      }
    }
    if (existing.p) {
      for (const [date, plats] of Object.entries(existing.p)) {
        if (date < since || date > until) nextP[date] = plats;
      }
    }
    if (patch.d) {
      for (const [date, val] of Object.entries(patch.d)) {
        if (num(val) > 0) nextD[date] = money(val);
      }
    }
    if (patch.p) {
      for (const [date, plats] of Object.entries(patch.p)) {
        nextP[date] = plats;
      }
    }
    nextAccounts[id] = {
      d: nextD,
      p: nextP,
      c: patch.c !== undefined ? patch.c : existing.c ?? null,
      u: patch.u !== undefined ? patch.u : Boolean(existing.u),
    };
  }

  return {
    version: 1,
    coveredSince: prevLedger?.coveredSince && prevLedger.coveredSince < since ? prevLedger.coveredSince : since,
    coveredUntil: prevLedger?.coveredUntil && prevLedger.coveredUntil > until ? prevLedger.coveredUntil : until,
    builtAt: prevLedger?.builtAt || new Date().toISOString(),
    recentRefreshedAt: new Date().toISOString(),
    accounts: nextAccounts,
  };
}
