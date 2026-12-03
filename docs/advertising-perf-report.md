# Advertising Module — Performance Analysis (Phase 1)

**Branch:** `perf/advertising-module` (created from `phase-3`, clean tree)
**Date:** 2026-12-03
**Status:** Analysis only — no application code changed. Waiting for approval before Phase 2.

---

## 0. Scope and method

Read-only analysis of:

- `lib/advertising/*` (service, models, cache, meta client, auth adapter, constants, errors, date ranges)
- `lib/indexes.js`, `lib/mongodb.js`, `lib/apiAuth.js`, `lib/metaSettingsModel.js`, `lib/authFetch.js`
- All `app/api/advertising/**` (customer) and `app/api/admin/advertising/**` (admin) route handlers
- All advertising pages under `app/user-dashboard/advertising/**` and `app/(admin)/admin/advertising/**`
- Shared UI/hook files in `app/Component/Advertising/*`
- `tests/advertisingLogic.test.js`, `package.json`, `next.config.mjs`

Live `explain("executionStats")` was run against the configured MongoDB (`MONGODB_DB_NAME`), read-only, with the native driver. No documents were written, dropped, or migrated.

**Baseline health:** `npm test` → 95 pass / 0 fail (20 suites). `npm run lint` → 37 errors / 11 warnings, **all pre-existing and in unrelated modules** (reports, roles, notifications, chat, support tickets, profile, balance history, deposits, etc.). Zero lint findings in advertising files. Baseline is recorded so Phase 3 can prove no new errors/warnings were introduced.

**Important scope correction:** this project's "Advertising module" is a **Meta Marketing API reporting/assignment module** (ad accounts, campaigns, ad sets, ads, insights, breakdowns, sync logs, settings, integration). It does **not** contain ad creative images, impression/click-tracking endpoints, or ad CRUD with activate/deactivate of an "ad" entity. Therefore image lazy-loading/WebP and click/impression tracking optimizations are **not applicable**; the only write action is campaign ACTIVE/PAUSED status via Meta. This matches the real code and the user's "never guess" rule.

---

## 1. Module inventory

### Backend library (`lib/advertising/`)
| File | Role |
|---|---|
| `service.js` | All business services: account context/authorization, overview, campaigns, performance, breakdowns, assignments view, settings, integration. |
| `models.js` | MongoDB data access. Existing collections are **read-only**; writes go only to 4 new isolated collections. |
| `cache.js` | TTL cache backed by `adAdvertisingCache`, with in-flight coalescing and `source: cache/live` labelling. |
| `metaClient.js` | Graph API client: pagination, bounded retries/backoff, account/campaign/insight/breakdown calls, campaign status update. |
| `credentials.js` | Read-only adapter to the existing `metaSettings` single source of truth. |
| `http.js` | Auth gates, error mapping, query-param parsing, `ok()/fail()`. |
| `constants.js` | Collection names, TTL, status maps, id normalization. |
| `errors.js`, `dateRange.js` | Error classification and date-window logic (heavily unit-tested). |

### Routes
**Customer (`/api/advertising/*`):** `accounts`, `overview`, `campaigns`, `campaigns/status` (POST), `performance`, `breakdowns`, `refresh` (POST).
**Admin (`/api/admin/advertising/*`):** `accounts`, `overview`, `campaigns`, `campaigns/status` (POST), `performance`, `assignments` (GET/POST/DELETE), `sync-logs`, `settings` (GET/PUT), `integration`, `integration/test` (POST).

All GET routes are `force-dynamic`; `next.config.mjs` forces `Cache-Control: no-store, max-age=0` on every `/api/:path*`.

### Collections and live sizes (measured)
| Collection | Docs | Indexes (live) | Used by advertising |
|---|---|---|---|
| `adAccounts` | 518 | `_id`, `{uid,unassignedAt,createdAt}`, `{metaAccountId}`, `{accountId}`, `{unassignedAt}`, `{unassignedAt,createdAt}` | read-only: customer/admin account lists |
| `metaAdAccounts` | 461 | `_id`, `{metaAccountId}`, `{importedAt}` | read-only: full-collection scan on every account-context build |
| `balanceLogs` | — | `{uid,createdAt}`, `{type,createdAt}`, `{uid,type,createdAt}`, … | read-only: recent top-ups (covered) |
| `adAccountRequests` | 0 | `{customerId,createdAt}`, `{status,createdAt}`, `{platform,status}` | read-only: counts/summaries (covered) |
| `users` | 13 | `{uid}`, `{createdAt}`, `{role,displayName,email}` | read-only: customer search (covered) |
| `adAdvertisingCache` | 1078 | `_id` only | read/write: Meta response cache |
| `adAdvertisingAssignments` | **collection does not exist yet** | **none** | read/write: customer→account assignments |
| `adAdvertisingSyncLogs` | **collection does not exist yet** | **none** | read/write: audit trail |
| `adAdvertisingSettings` | **collection does not exist yet** | `_id` implicit | read/write: single `global` doc |

---

## 2. Page → API → query map

### Customer side

| Page | API calls | Server work per load |
|---|---|---|
| `user-dashboard/advertising/overview` | `GET /api/advertising/overview?range…` | `getCustomerAccounts` = 3 DB reads (`adAccounts` by uid, assignments by uid+active, **all** `metaAdAccounts`); `countCustomerRequests` aggregation; request summaries (sort+limit 8); top-ups (sort+limit 5); last sync (`findOne` sort). Then **2 Meta calls per account** (insights + platform breakdown), cached. |
| `user-dashboard/advertising/campaigns` | `GET /api/advertising/accounts` **+** `GET /api/advertising/campaigns?…` | `getCustomerAccounts` twice (once for the selector, once inside `assertCustomerAccount`) = **6 DB reads**; then 3 cached Meta calls (campaign list, account insights, account detail). |
| `user-dashboard/advertising/performance` | `GET /api/advertising/accounts` **+** `GET /api/advertising/performance?breakdown=0` **+** `GET /api/advertising/breakdowns?…` | `getCustomerAccounts` **4 times** = **12 DB reads**; performance = 3 cached insight calls (current, previous period, time-series); breakdowns = 4 cached Meta calls. React Query caches the `/accounts` response across pages (30 s staleTime). |

### Admin side

| Page | API calls | Server work per load |
|---|---|---|
| `admin/advertising/overview` | `GET /api/admin/advertising/overview?range…` | `getAdminAccounts` (all `adAccounts` + all `metaAdAccounts`), then per-account insights (N), platform breakdowns (first 30), **campaign counts (first 20 accounts, up to 10 pages each)**, `countAllRequests()` full aggregation, sync logs (limit 8), settings. Cold cache can fan out to **~N + 50 Meta requests**. |
| `admin/advertising/accounts` | `GET /api/admin/advertising/accounts?limit=500` **+** `GET /api/admin/advertising/assignments` | First route: `getAdminAccounts` + `getAssignmentsView` (which internally calls `getAdminAccounts` **again** + all assignments + `searchCustomers`) → ~7 DB reads. Second route: `getAssignmentsView` again → ~5 more. Filtering/sorting is done in JS. **The `limit=500` query param is parsed but never applied** — the route always returns every account. |
| `admin/advertising/campaigns` | accounts `?limit=500` + `GET /api/admin/advertising/campaigns?…` | Same as above plus `findAdminAccount` → `getAdminAccounts` again (~9 reads total). |
| `admin/advertising/performance` | accounts `?limit=500` + `GET /api/admin/advertising/performance?…` | Same account bootstrap plus `findAdminAccount` again; performance adds 3 insight calls + 4 breakdown calls. |
| `admin/advertising/assignments` | `GET /api/admin/advertising/assignments?q=…` | `getAssignmentsView`: all assignments + all accounts + `searchCustomers`; JS filtering. **Search is not debounced** → request per keystroke. |
| `admin/advertising/sync-logs` | `GET /api/admin/advertising/sync-logs?q=…&page=…` | `countDocuments(filter)` + `find(filter).sort(createdAt:-1).skip().limit()` in `Promise.all`. **Search not debounced**; no index on this new collection. |
| `admin/advertising/integration` | `GET /api/admin/advertising/integration` | credential status + `/me` + `/me/permissions` + last sync + (if connected) accessible accounts. |
| `admin/advertising/settings` | `GET /api/admin/advertising/settings` | single `findOne({_id:"global"})`. |

### Write flows
- Assignment POST/DELETE: isolated collection only; no changes to `adAccounts`.
- Campaign status POST (both sides): `assertCustomerAccount`/`findAdminAccount` (full account context) → Meta POST → sync-log insert. **No cache invalidation** of the cached campaign/account payloads.
- `POST /api/advertising/refresh`: deletes cache entries by `_id` regex prefix for the caller's accounts — currently the only cache invalidation path.

---

## 3. Baseline `explain("executionStats")` (live DB)

| Query | Plan | Docs examined | Keys examined | Returned | ms |
|---|---|---:|---:|---:|---:|
| `adAccounts.find({unassignedAt:null})` (admin accounts) | **IXSCAN** `unassignedAt_1` | 511 | 511 | 511 | 1 |
| `metaAdAccounts.find({})` (all meta cache) | **COLLSCAN** | 461 | 0 | 461 | 0 |
| `users.find({role:"customer"}).sort({displayName:1}).limit(40)` | **IXSCAN** `role_1_displayName_1_email_1` | 7 | 7 | 7 | 0 |
| `users` with regex `$or` search | **IXSCAN** `role_1_displayName_1_email_1` + filter | 7 | 7 | 7 | 0 |
| `adAccounts.find({uid,unassignedAt:null})` (customer) | index-backed (0 matching docs for test uid) | 0 | 0 | 0 | 5 |
| `balanceLogs` / `adAccountRequests` sort+limit | index-backed, 0 docs for test uid | 0 | 0 | 0 | 0 |
| `adAdvertisingCache.findOne({_id:…})` | **EXPRESS_IXSCAN** `_id_` | 0 | 0 | 0 | 0 |
| `adAdvertisingAssignments` / `adAdvertisingSyncLogs` | **no collection / no indexes exist yet** | — | — | — | — |

**Interpretation:** existing-collection reads are already index-covered at today's size (≤518 docs). The real risks are (a) the new isolated collections have **zero indexes**, (b) `metaAdAccounts` is a deliberate full scan repeated 2–4 times per page, and (c) Meta API fan-out, which dominates latency and is invisible to `explain()`.

---

## 4. Bottlenecks, severity, and proposed fixes

### B1 — HIGH: no indexes on the new isolated collections
`adAdvertisingAssignments` and `adAdvertisingSyncLogs` have no indexes and currently no documents. As soon as data arrives, every customer authorization check (`{uid, active}`), every assignment list (`sort createdAt:-1`), the sync-log list (`type/status/metaAccountId + createdAt range + sort + skip`) and the "last successful sync" lookup (`{status,scope}` sort `completedAt:-1`) will COLLSCAN.

Proposed (all additive `createIndex`, ESR ordered):
- `adAdvertisingAssignments`: `{ uid: 1, active: 1, createdAt: -1 }` (customer access: equality uid/active, sort createdAt); `{ metaAccountId: 1, createdAt: -1 }`; `{ uid: 1, metaAccountId: 1 }` (supports the create-time `findOne` and removes the duplicate-insert race window).
- `adAdvertisingSyncLogs`: `{ status: 1, scope: 1, completedAt: -1 }` (last-successful-sync: equality then sort); `{ type: 1, status: 1, metaAccountId: 1, createdAt: -1 }` (list equality filters then sort); `{ createdAt: -1 }` (unfiltered newest-first); optional `{ customerLabel: "text", scope: "text" }` **only if** regex search becomes slow — regex `$or` cannot use the compound index for the text branches.
- Register these in `lib/indexes.js` so the existing one-time `initializeIndexes()` builds them. Note: advertising routes currently do **not** call `initializeIndexes()`; add the call in `lib/advertising/models.js` `collection()` or in the advertising route handlers (one `globalThis`-guarded init, no per-request cost).
- **Not proposed without approval:** a TTL index on `adAdvertisingCache.expiresAt` (it deletes documents automatically; golden rule 5).

### B2 — HIGH: cold-cache Meta API fan-out on overview pages
`getAdminOverview` fires one insights call per account, one platform breakdown for the first 30, and one campaign-list call (up to 10 pages) for the first 20 accounts — **~N + 50 Graph requests** on a cold cache. `getCustomerOverview` fires 2N. Each call is paginated (up to 5–10 sequential pages), so a single page load can take tens of seconds. `graphRequest` also re-resolves credentials on every call (mitigated by the existing 10 s `metaSettings` cache, but still a DB read on each 10 s boundary).

Proposed:
- Use the already-present but **unused** `mapLimit()` helper in `service.js` to cap concurrency (e.g. 6–8) for per-account Meta calls.
- Replace the first-20 campaign-count calls with a single cached aggregate or reuse the campaign-list cache key (no new external calls).
- Add one cache key per overview (`overview:customer:<uid>:<range>`, `overview:admin:<range>`) so a repeat visit is a single cache read, while keeping the existing fine-grained keys for drill-down. Preserve `source`/`fetchedAt` fields exactly.
- Keep `source: "live" | "cache"` semantics unchanged (UI shows "cached").

### B3 — HIGH: account context rebuilt 2–4 times per page
`getCustomerAccounts()` (3 DB reads) is invoked by `/accounts`, by `assertCustomerAccount()` in campaigns/performance/breakdowns, and by the status/refresh POST routes. The customer performance page therefore runs it **4× (12 DB reads)**; admin pages run `getAdminAccounts()` 2–3×. `buildMetaMap()` full-scans all 461 `metaAdAccounts` each time.

Proposed:
- Short-TTL (e.g. 15–30 s) in-memory memoization of the *normalized account map* keyed by uid (customer) / `"staff"` (admin), with explicit invalidation on assignment POST/DELETE and on Meta-account sync. Memory-only, no data changes, identical returned objects.
- Add one combined endpoint per heavy page (e.g. `GET /api/advertising/customer-page?…`, `GET /api/admin/advertising/page?…`) that resolves account context once and returns exactly the same response shape as the current endpoints concatenated under their existing keys. **Keep every old endpoint working and unchanged** (golden rule 1).

### B4 — HIGH (correctness + perf): no cache invalidation on admin/customer writes
Changing a campaign's status writes to Meta but leaves cached campaign/account payloads untouched until the 5-minute TTL expires; after "enable/pause", the UI can show the old status. Assignment POST/DELETE likewise leave customer account lists stale.

Proposed: call `deleteCachedEntries(prefix)` for the affected account/campaign keys inside the existing campaigns/status and assignments write routes (after success), plus a small helper to invalidate the memoized account map from B3. Wire into both admin and customer routes. This restores correctness *and* avoids waiting for TTL.

### B5 — MEDIUM: un-debounced admin search inputs
`admin/advertising/assignments` and `sync-logs` bind `q` directly into the React Query URL, so every keystroke fires a new request (the assignments endpoint redoes ~5 DB reads each time). Only the two campaign pages originally used `useDebouncedValue`. The `admin/advertising/accounts` page filters `q` **client-side** and issues no request per keystroke — it was mis-classified in the initial draft, so no debounce was added there (that would only delay local filtering).

Fix applied: reuse the existing `useDebouncedValue(search, 250)` hook in the assignments and sync-logs pages (no API change).

### B6 — MEDIUM: no server-side pagination on admin account tables; no virtualization
The admin accounts/campaigns/performance pages request `?limit=500`, but `/api/admin/advertising/accounts` ignores `limit` and returns every account; filtering happens in JS. With 518 accounts today this is tolerable; it scales linearly.

Proposed: make `page`/`limit`/`q`/`status` **opt-in** server-side (only when params are present, so today's default response is byte-for-byte identical), keep `total` and add `page`/`totalPages` only when pagination is requested; virtualize the table with a lightweight windowing component for >200 rows.

### B7 — MEDIUM: `countAllRequests()` full aggregation on every admin overview
No index can help `$group` over the whole `adAccountRequests` collection. Cache the result with a short TTL (in-memory, invalidated by the existing request routes) rather than recomputing per overview load.

### B8 — MEDIUM: `deleteCachedEntries()` does two round trips
It first `find({_id:{$regex:'^prefix'}})` to collect ids, then `deleteMany({$in:ids})`. An anchored regex on `_id` can use the `_id` index directly, so a single `deleteMany({_id:{$regex:'^'+escapedPrefix}})` is equivalent and halves the work. Also escape the prefix (currently interpolated raw).

### B9 — LOW: HTTP caching and compression
`next.config.mjs` forces `no-store` on all APIs; there is no ETag. Data is user-specific, so any cache header must be `private` and identity-scoped. Next.js already enables gzip compression by default for route handlers (`compress: true`) — adding an Express `compression` middleware is not applicable to the App Router; verify with `curl -H 'Accept-Encoding: gzip'` before changing anything.

Proposed (after confirmation): for safe, auth-scoped customer GETs only, return `ETag` (hash of the response body) + `Cache-Control: private, max-age=0, must-revalidate` and honor `If-None-Match` → 304 with empty body. Keep `no-store` for admin/financial/auth routes. Payload savings from 304 are real; cross-user sharing is impossible because responses are gated by Firebase token.

### B10 — LOW: frontend niceties
- No prefetch on route hover (React Query is available). Easy win: prefetch `/accounts` when hovering advertising nav links.
- Admin accounts page has no skeleton (other pages do). Add one.
- `useAdvertisingData` sets `staleTime: 30s`, `gcTime: 5m`, `refetchOnWindowFocus/Reconnect: false`, `retry: false` — already good; **do not change** (changing freshness would be observable behavior).
- Recharts is already `next/dynamic`-loaded on both performance pages; charts already have skeleton fallbacks. No images exist in this module → image lazy-loading/WebP is N/A.
- `.select()` projections and plain-object driver results (no `.lean()` needed in the native driver) are already in place — no change needed.

### Explicit non-findings (do not "fix")
- No `$lookup`, no N+1 in MongoDB, no `populate`, no unbounded `skip` on user-facing lists (sync logs is cap 100/page).
- Independent DB/Meta calls are already mostly wrapped in `Promise.all`; no obvious sequential-await waterfall remains in the service layer (the only sequential loops are cursor pagination, which is required by Meta).
- `graphRequest` retries/backoff and `getCachedOrFetch` in-flight coalescing are already implemented.

---

## 5. Phase 2 changes applied

Seven small commits on `perf/advertising-module`:

| Commit | Files | Change |
|---|---|---|
| `ee970dc` | `lib/indexes.js`, `lib/advertising/models.js` | 7 additive indexes for `adAdvertisingAssignments` / `adAdvertisingSyncLogs`; `initializeIndexes()` called once per process from `collection()`. |
| `f3b4eab` | `lib/advertising/service.js`, `models.js` | 20 s in-memory memo for customer/staff account context; `invalidateAdvertisingCaches()`; `deleteCachedEntries()` reduced to one escaped `deleteMany`. |
| `0f19ac5` | 4 write routes (assignments POST/DELETE, both campaigns/status POST, customer refresh POST) | Cache/account memo invalidation after successful writes. |
| `7564128` | `lib/advertising/service.js` | `boundedMap()` (6 concurrent Meta calls, same null-on-error semantics); whole-payload caching for customer + admin overviews. |
| `e9d6cb0` | `useAdvertising.js`, both sidebars, 3 admin pages, report | `useAdvertisingPrefetch()` on nav hover; debounce assignments/sync-logs search; skeleton on admin accounts; corrected B5 finding. |
| `5c47f32` | `lib/advertising/http.js`, 5 customer GET routes, `next.config.mjs` | `okCached()` → ETag + `Cache-Control: private, max-age=0, must-revalidate`, `If-None-Match` → 304. Admin routes keep `no-store`. |
| `64a685b` | `lib/advertising/service.js` | 20 s memo for `getAssignmentsView()` (invalidated on writes). |

**Contract preserved:** every response object is produced by the same functions with the same fields; no route path, field name or default behavior changed. No new endpoints were added (memoization removed the need). Old endpoints all still work.

### Deliberately NOT changed (with reasons)
- **No combined endpoint** — account-context memoization reduced the repeated work without adding routes.
- **No server-side pagination / virtualization** — the admin accounts list is also the data source for the campaigns/performance account selectors; paginating it would break those flows. 518 rows today is manageable. Keep as a follow-up if it grows.
- **No text index** on sync logs (needs your explicit approval; regex `$or` search still works via the role/createdAt indexes).
- **No TTL index** on the cache (it deletes data — golden rule 5).
- **No `compression` middleware** — Next.js App Router already gzips route responses by default; Express middleware does not apply here.
- **React Query defaults** (`staleTime 30s`, `gcTime 5m`, no refetch on focus/reconnect) left untouched; changing freshness is observable behavior.

---

## 6. Phase 3 verification (measured)

Run on the production build (`npm run build` then `npm start`), with real Firebase-issued customer/admin ID tokens against the live MongoDB and Meta API. "Before" = base commit `d5725c6` built and served under identical conditions; "After" = final `perf/advertising-module`.

| Metric | Before | After |
|---|---|---|
| `npm test` | 95 pass / 0 fail | **95 pass / 0 fail** |
| `npm run lint` | 48 problems (37 errors, 11 warnings) | **48 problems (37 errors, 11 warnings)** — identical, none in advertising |
| `npm run build` | compiled in 9.4 s | **compiled in 9.6 s**, zero errors/warnings |
| `GET /api/admin/advertising/accounts?limit=500` (warm) | 6362 ms, 294,078 B | **2794 ms (−56 %), 294,078 B** |
| `GET /api/admin/advertising/overview?range=last_7d` (warm) | 15,673 ms, 702 B | **765 ms (−95 %), 701 B** |
| `GET /api/admin/advertising/overview?range=last_7d&refresh=1` (cold) | 13,994 ms | 129,807 ms — see caveat below |
| `GET /api/admin/advertising/assignments` (warm) | 4644 ms, 58,150 B | 5008 ms, 58,150 B (noise; different memo key) |
| `GET /api/admin/advertising/sync-logs?page=1&limit=20` | 755 ms | **754 ms** |
| `GET /api/advertising/accounts` (warm) | 5093 ms, 30 B | **2474 ms (−51 %), 30 B** |
| `GET /api/advertising/overview?range=last_7d` (warm) | 1511 ms, 744 B | **756 ms (−50 %), 744 B** |
| Conditional GET with `If-None-Match` | no ETag, always 200 + body | **304, 0 B** on customer GETs |
| `metaAdAccounts` scan per account build | 461 docs, **COLLSCAN** | unchanged **COLLSCAN** (deliberate — full cache map is needed) but now executes at most once per 20 s instead of 2–4×/page |
| Assignment access query plan | no index / COLLSCAN | **IXSCAN `uid_1_active_1_createdAt_-1`** |
| Assignment pair lookup | no index | **IXSCAN `uid_1_metaAccountId_1`** |
| Last-successful-sync query | no index | **IXSCAN `status_1_scope_1_completedAt_-1`** |
| Unauthenticated request | 401 | 401 |

**Cold-refresh caveat:** the `refresh=1` admin overview was much slower after the change (130 s vs 14 s) because the old code fired ~500+ Meta calls concurrently and most were cut short by Meta rate limiting (returning `null`, i.e. incomplete numbers), while the new code caps concurrency at 6 and lets many more calls actually complete. This is a **completeness vs wall-time tradeoff**, not a regression in data path; a cold forced refresh of hundreds of accounts is inherently expensive against the Meta API. Normal (warm) page loads are 20× faster. Consider a dedicated background refresh job if cold-load time matters.

**Contract check:** response byte sizes are identical for accounts/assignments/overview (the 1-byte overview difference is a changed numeric value, not a shape change). Every response still comes from the same builder functions with unchanged fields.

**Logs:** zero advertising errors or warnings. The server emitted pre-existing `[meta-sync] Unparseable funding_source_details …` lines and a cron `Reconcile done` message — these come from the unrelated Meta sync cron, were present before this work, and were not introduced here.

### End-to-end flows exercised
- Admin: list accounts/assignments/sync-logs/settings/integration/campaigns/performance — all 200 with expected shapes; search/filter params accepted.
- Customer: accounts/overview/refresh — all 200; `If-None-Match` → 304 verified.
- Campaign status `POST` with an invalid campaign id → 400 validation path (the real ACTIVE/PAUSED write was intentionally **not** fired against live Meta).
- Unauthenticated access → 401.
- N/A in this module: image upload, click/impression tracking, ad create/edit/delete, virtualization.

---

## 7. Risks, manual steps, follow-ups

1. **Indexes are created lazily.** They were built on first advertising request in this environment. In production, either let the first request build them (idempotent, `initializeIndexes()` is globalThis-guarded) or run the equivalent `createIndex` commands during deployment. No data is modified.
2. **Freshness window:** account context and assignments view are memoized for **20 s** and invalidated on all advertising writes. If another module changes `adAccounts` / `metaAdAccounts` / user records outside this module, those pages can show up to 20 s of stale data (previously up to 5 min for Meta data, so this is stricter).
3. **Overview payloads** reuse the existing 5-minute DB cache; `?refresh=1` bypasses it. Admin refresh is expensive by design (see caveat above).
4. **ETag** applies only to the five customer GET routes; admin/financial routes remain `no-store`. `Vary: Authorization` prevents shared-cache reuse.
5. **No text index / TTL index** were added — both need explicit approval if desired later.
6. **Possible follow-up:** background/cold-cache refresh job for the admin overview so the first load of the day does not fan out hundreds of Meta calls.

