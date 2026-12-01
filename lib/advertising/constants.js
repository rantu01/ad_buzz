// Constants shared by the Advertising Management System.
//
// DATABASE SAFETY: every collection named here is NEW and isolated from the
// existing business collections (users, adAccounts, metaAdAccounts,
// metaSettings, balanceLogs, deposits, adAccountRequests, ...). The system
// only ever READS those existing collections; all writes go to the
// collections listed in NEW_COLLECTIONS below and are triggered by explicit,
// authorized user actions (never by import, build or test).

export const ADV_DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

// Meta credentials are NOT part of this list: the existing `metaSettings`
// document written by /admin/meta-api is the single configuration source.
export const NEW_COLLECTIONS = {
  CACHE: "adAdvertisingCache",
  ASSIGNMENTS: "adAdvertisingAssignments",
  SYNC_LOGS: "adAdvertisingSyncLogs",
  SETTINGS: "adAdvertisingSettings",
};

// Meta Graph API version. Kept in one place so /admin/advertising/settings can
// show it and the service layer can honor a server-side override.
export const DEFAULT_META_API_VERSION = "v22.0";

export function getMetaApiVersion() {
  const raw = String(process.env.META_API_VERSION || "").trim();
  return /^v\d+(\.\d+)?$/.test(raw) ? raw : DEFAULT_META_API_VERSION;
}

export const GRAPH_BASE = () => `https://graph.facebook.com/${getMetaApiVersion()}`;

// Default cache TTL (5 minutes). Overridable by the isolated settings doc or
// by META_CACHE_TTL_MS in the environment.
export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;

export function getCacheTtlMs() {
  const raw = Number(process.env.META_CACHE_TTL_MS);
  if (Number.isFinite(raw) && raw > 0) return Math.min(Math.floor(raw), 24 * 60 * 60 * 1000);
  return DEFAULT_CACHE_TTL_MS;
}

// Meta ad account status codes (documented by Meta). Unknown codes are
// reported as unknown — never guessed as healthy.
export const META_ACCOUNT_STATUS = {
  1: { label: "Active", health: "healthy" },
  2: { label: "Disabled", health: "at-risk" },
  3: { label: "Inactive", health: "warning" },
  4: { label: "Pending Review", health: "warning" },
  7: { label: "Pending Risk Review", health: "warning" },
  8: { label: "Pending Settlement", health: "warning" },
  9: { label: "In Grace Period", health: "warning" },
  100: { label: "Pending Closure", health: "at-risk" },
  101: { label: "Closed", health: "at-risk" },
  202: { label: "Restricted", health: "at-risk" },
  203: { label: "Temporarily Restricted", health: "at-risk" },
};

export const CAMPAIGN_STATUS = {
  ACTIVE: "ACTIVE",
  PAUSED: "PAUSED",
  ARCHIVED: "ARCHIVED",
  DELETED: "DELETED",
};

export const DATE_PRESETS = {
  today: { label: "Today", days: 1 },
  yesterday: { label: "Yesterday", days: 1, offset: 1 },
  last_7d: { label: "Last 7 days", days: 7 },
  last_14d: { label: "Last 14 days", days: 14 },
  last_30d: { label: "Last 30 days", days: 30 },
  this_month: { label: "This month", preset: "this_month" },
  last_month: { label: "Last month", preset: "last_month" },
  this_quarter: { label: "This quarter", preset: "this_quarter" },
  this_year: { label: "This year", preset: "this_year" },
};

// Meta insight fields. Breakdowns are requested one at a time because Meta
// only allows a restricted set of combinations and silently drops others.
export const INSIGHT_FIELDS = {
  summary: "spend,impressions,clicks,reach,ctr,cpc,cpm,cpp",
  results: "actions,action_values,cost_per_action_type,purchase_roas,website_purchase_roas",
  timeseries: "spend,impressions,clicks,reach,ctr,cpc,cpm",
};

export const BREAKDOWN_FIELDS = {
  placement: { field: "placement", label: "Placement" },
  age: { field: "age", label: "Age" },
  gender: { field: "gender", label: "Gender" },
  device: { field: "device_platform", label: "Device" },
  platform: { field: "publisher_platform", label: "Platform" },
  region: { field: "region", label: "Region" },
};

export const METRIC_LABELS = {
  spend: "Spend",
  results: "Results",
  reach: "Reach",
  clicks: "Clicks",
  impressions: "Impressions",
  ctr: "CTR",
  cpm: "CPM",
  cpc: "CPC",
  roas: "ROAS",
};

export function normalizeAccountId(raw) {
  return String(raw || "").trim().replace(/^act_/i, "").replace(/[^\d]/g, "");
}

export function metaAccountId(raw) {
  const id = normalizeAccountId(raw);
  return id ? `act_${id}` : null;
}
