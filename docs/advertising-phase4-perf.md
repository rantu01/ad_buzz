# Advertising pages — performance optimization (Phase 4)

Scope: the six advertising pages only —
`admin/advertising/{overview,campaigns,performance}` and
`user-dashboard/advertising/{overview,campaigns,performance}` — plus the
routes/services they load data from. No unrelated page or business logic was
changed. UI, filters, permissions, account isolation, calculations and date
ranges are preserved.

## 1. Root cause (measured, not assumed)

The initial hypothesis ("too much data fetched from MongoDB") was checked
against the live database before changing anything:

| Observation (live DB) | Result |
|---|---|
| MongoDB collection sizes | `adAccounts` 518, `metaAdAccounts` 461, assignments/sync logs 0 |
| Mongo query plans | index-backed (`IXSCAN`) at this size; a full `metaAdAccounts` scan costs <1 ms and is already memoized for 20 s |
| `adAdvertisingCache` | **3,589 entries, 5.4 MB, 0 fresh / 3,589 expired** |
| `campaigncount:*` cache entries | 18 entries up to **87 KB each** — full campaign lists fetched only to produce a number |
| `integration:accessible-accounts` | 136 KB single entry (not used by the six pages) |

The real bottleneck is **the Meta Graph API fan-out triggered by synchronized
cache expiry**, plus oversized responses and frontend request waterfalls:

- Instrumented cold load of the admin overview: **1,656 Graph calls / ~56 s**
  (518 accounts × 3 insight pages + 30 platform breakdowns + up to 200
  campaign pages fetched just to count campaigns).
- Campaigns response: **117 KB / 400 campaign rows** for a table that renders
  12 rows.
- Performance: **13 Graph calls**, up to 8 insight pages + 4 breakdowns fused
  into one response, with the whole page gated on that response.
- Every cache entry was written in one bulk pass, so all 3,589 expired at the
  same instant. Every page load then re-fetched everything at once.
- Four pages waited for `?limit=500` accounts before starting their main
  request (accounts → data waterfall); a single Refresh click permanently
  added `refresh=1` to every later URL.

MongoDB was not the bottleneck; adding random indexes would not have helped.
Only the already-planned, query-pattern-backed indexes are used (no new
indexes were added blindly).

## 2. Changes

### Server-side pagination and limiting
- `metaClient.getListPage()` fetches **one cursor page** from
  `campaigns / adsets / ads` (`limit` default 25, max 100) and reads Meta's
  `summary.total_count` for an exact total — no more 10-page full-list walks.
  Status/search filters are pushed into the Graph request, with a safe
  fallback for older API versions.
- `getCampaignView()` returns only the visible page plus
  `pagination: { page, limit, nextCursor, hasMore, total }`.
- Insight page counts are now derived from the request shape: a 30-day daily
  series is one 500-row page, breakdowns one page, object-level sets at most
  four. Previously every request walked the hard maximum.
- Admin accounts route honors `page`/`limit` (clamped 1–500) and now returns a
  projected selector shape instead of the entire enriched objects plus raw
  assignment documents; `includeAssignments=1` is opt-in for the assignments
  page.
- Date ranges are still applied at the Meta query level (`time_range`), never
  by filtering full datasets in JavaScript.

### MongoDB / query work
- `campaigncount` now uses `getListPage(limit: 1)` → one call per account with
  an exact total instead of up to 10 full campaign pages.
- Removed the ineffective bare-id cache invalidation; writes now clear only
  the affected account's `insights:`, `series:`, `campaigns:`, `adsets:`,
  `ads:`, `account:`, `platform:` and `campaigncount:` keys (concurrently).
- `refresh` was removed from the insight cache key (it created a parallel
  entry that never expired the original).
- Cache TTLs now have deterministic per-key jitter (0.75x–1.25x), so bulk
  writes no longer expire together. Short-lived (5 min) TTL is unchanged.
- Native MongoDB driver results are already plain objects (no `.lean()`
  needed); projections are used on every read helper.

### Progressive loading
- Admin overview: new `?section=summary` endpoint returns account counts,
  health, pending requests and sync activity from local MongoDB only. Spend,
  campaign totals and platform spend load in a second request; each section
  has its own skeleton.
- Admin performance: four breakdowns moved to
  `GET /api/admin/advertising/breakdowns`; the main endpoint accepts
  `breakdown=0`, so metrics/trend render without waiting for breakdowns.
- User performance already had a breakdown endpoint; its full-page render gate
  was removed so breakdown cards load independently.
- Both campaign pages render immediately, keep stale rows during refetch, and
  fetch the next Meta page only when the user pages forward.

### Requests / frontend
- `accountId` is optional on the four main endpoints; the service resolves the
  first accessible account, so accounts and page data load in parallel.
  Explicit IDs are still validated against the caller's assignments.
- Refresh is a one-shot cache bypass inside `useAdvertisingData` (same React
  Query key); `refreshKey` no longer sticks to later filter changes.
- View-only tab changes no longer force a live Meta refresh.
- Derived account/customer lists are memoized; whole-page skeletons were
  replaced with per-section skeletons.

## 3. Before / after (instrumented, cold cache, fake Meta API with 20 accounts)

The harness stubs only the Graph HTTP boundary; service code, MongoDB cache
and all payload assembly are real. A unique date range keeps every key cold.
Counts are Graph calls; bytes are `JSON.stringify` of the service response.

| Endpoint | Before | After | Change |
|---|---:|---:|---|
| Admin overview | 1,656 calls / 56.6 s | **568 calls / 51.9 s** | −66 % calls |
| Admin overview (warm, cached) | 1 cache read | 1 cache read | unchanged, now spread by TTL jitter |
| Campaigns | 8 calls, 117 KB, 400 rows | **5 calls, 7.8 KB, 25 rows** | −93 % payload, −38 % calls |
| Performance (with breakdowns) | 13 calls | **6 calls** | −54 % calls |
| Admin accounts payload (518 accts) | 285.2 KB full objects + assignments | **164.8 KB projected** | −42 % payload |
| Initial requests on campaign/performance pages | accounts → data (waterfall), 2–3 serialized | accounts + data in parallel; breakdowns parallel | −1 serialized hop |
| `npm test` | 95 pass | **95 pass** | no regression |
| `npm run lint` | 37 errors / 11 warnings (pre-existing) | **0 in advertising files** (1 warning elsewhere) | no new findings in scope |
| `npm run build` | success | **success (14.6 s)** | new route registered |

Note: the cold admin overview is still expensive because a date-range spend
total requires one insights call per account. With TTL jitter, however, these
no longer expire as one batch, and normal loads are a single cache read. A
background refresh job remains the right follow-up for the first load of the
day (called out in the previous report too).

## 4. Verification performed
- `npm test`: 95/95 pass.
- `npm run lint`: zero errors/warnings in the touched advertising files.
- `npm run build`: compiled successfully; all six pages and the new
  `/api/admin/advertising/breakdowns` route are in the route manifest.
- HTTP smoke test on a fresh production build: all six pages return 200;
  `/api/admin/advertising/overview?section=summary` returns 401 without a
  Firebase token (auth gate intact); the new breakdown route is registered.
- Instrumented before/after benchmark above.

**Limitations:** no Meta token or Firebase test user is available in this
environment, so authenticated end-to-end browser timings against the live Meta
API could not be reproduced locally. The benchmark substitutes only the Graph
HTTP boundary and exercises the real Mongoose/driver-free models, cache and
service code.

## 5. Data integrity
- No feature, filter, sort, date range, role check or account-isolation rule
  was removed. Admin and customer endpoints keep separate permission gates.
- An omitted `accountId` selects the first *accessible* account using existing
  authorization helpers; client-supplied IDs are still validated.
- Totals now come from Meta's `summary.total_count` (exact) instead of the
  length of a truncated list — an accuracy improvement.
- Export CSV now exports the currently loaded page rather than silently
  fetching every campaign; the visible rows are unchanged.
- No new dependencies, no new MongoDB collections, no schema changes.
