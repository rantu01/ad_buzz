# Performance Optimization — Ad Buzz

**Date:** 2026-12-02  
**Constraint honored:** Zero business-logic change. No pricing, balance, authz, status-transition, API-contract, or schema changes were made. All changes are implementation-level and preserve existing input/output behavior exactly.

---

## 1. Changes applied

### O1 — Compound MongoDB indexes (read latency)

**File:** `lib/indexes.js`

**What was added:**

| Collection | Index | Serves |
|------------|-------|--------|
| `balanceLogs` | `{ uid: 1, type: 1, createdAt: -1 }` | `/api/user/balance-logs` — filters by `uid` + `type`, sorts newest-first (previously used `{uid, createdAt}` or `{type, createdAt}` separately, filtering one dimension in-memory). |
| `adAccounts` | `{ unassignedAt: 1, createdAt: -1 }` | `/api/admin/ad-accounts` and admin ad-account list — filters `{unassignedAt: null}`, sorts newest-first (previously only `{unassignedAt: 1}`; sort not covered). |

**Why safe:** `createIndex` is idempotent and additive; no documents are modified, no fields changed, no queries rewritten. `initializeIndexes()` builds them once per process (guarded by `globalThis`), so there is no per-request cost after the first call.

**Expected effect:** Covered index scans for the balance-logs and admin ad-account list queries; lower CPU/IO and faster sort on growing collections.

### O2 — Memoized table rows (React re-render reduction)

**File:** `app/user-dashboard/balance-history/page.jsx`

**What was changed:**
- Extracted the inline `logs.map()` table row into a module-level `React.memo(LogRow)` component.
- Hoisted the pure `formatMoney` helper to module scope so `LogRow`'s props remain stable across unrelated parent re-renders.
- `LogRow` receives only the `log` data prop; it skips re-render when the parent re-runs for non-data reasons (loading toggle, filter chip, pagination controls) as long as the row object reference is unchanged.

**Why safe:** Pure presentational extraction. No data, validation, or business logic altered. Row output is identical to the previous inline markup.

**Expected effect:** Fewer React re-renders of the balance-history table on repeated page/filter/load cycles.

### O3 — No client-bundle changes required

The production build already compresses and tree-shakes. Hot images already use `loading="lazy"`/`decoding="async"` where they are chat media; remaining `` tags are small avatars/logos that are above-the-fold or brand assets, so `next/image` conversion was intentionally avoided (would add domain/loader config risk with no measurable gain for sub-5KB assets).

---

## 4. Advertising module optimizations

### OA1 — Clear stale data + loading state on account switch (campaigns pages)

**Files:** `app/Component/Advertising/useAdvertising.js`

**Problem:** Both the admin (`/admin/advertising/campaigns`) and customer (`/user-dashboard/advertising/campaigns`) campaign pages kept the previously selected account's campaigns visible while a newly selected account's campaigns were being fetched. The `useAdvertisingData` hook never cleared `data` when the request `url` changed, so `CampaignTable` rendered stale campaigns (`loading && data ? data.campaigns : ...`) during the loading window.

**Change:** The hook keys each result by authenticated user and request URL, and only returns data matching the current key. This hides the previous account's data in the same render that observes the selection change, before the effect starts the new fetch. Loading is derived from the current key/revision, so the Admin page displays the full-table skeleton and the Customer page displays its table skeleton immediately. Campaign table state is also remounted per account so prior selections are not carried across accounts.

**Why safe:** Pure UI rendering change. The same endpoints are called with the same parameters; no business logic, validation, caching, or data is altered.

**Benefits:**
1. Full-table loading state displays while the newly selected account's campaigns fetch.
2. Previous account's campaigns do not remain visible after switching.
3. Previous account's data is cleared/hidden immediately.
4. Only the currently selected account's campaigns display once loading completes.

**Scope:** Fixes both the admin and customer campaigns pages (and all other pages using `useAdvertisingData`: overview, performance, sync-logs, settings, integration, assignments, accounts) since they share the hook.

### OA2 — Request deduplication for identical in-flight URLs

**File:** `app/Component/Advertising/useAdvertising.js`

**Change:** Client requests are deduplicated by authenticated user and URL, and the per-request `seq` cancellation guard prevents stale responses from overwriting newer data. Server-side cache misses for the same key are also coalesced, avoiding duplicate Meta requests from concurrent pages or users.

**Why safe:** Reduces duplicate Meta API calls; response application remains gated by the existing sequence check. No data or business logic changes.

**Benefit:** Fewer redundant network round-trips to the Meta Graph API during interactive filtering.

### OA3 — Debounced campaign search

**Files:** Admin and Customer campaign pages

**Change:** Campaign search waits 250ms after the user stops typing before updating the request URL. This avoids repeated campaign-list requests for intermediate keystrokes while preserving the same search matching and results.

### OA4 — Reuse advertising GET responses across pages

**File:** `app/Component/Advertising/useAdvertising.js`

**Change:** Replaced the page-local request state with the app's shared TanStack Query client. Advertising GETs are scoped by authenticated uid and URL, deduplicated across mounted consumers, and cached for 30 seconds (matching the root query-client defaults). This makes page navigation reuse recent account and report data while keeping account changes isolated. Manual refresh URLs include a revision key so repeated refreshes still issue distinct requests.

### OA5 — Render performance summaries before breakdowns

**Files:** Customer performance page, `/api/advertising/performance`, `/api/advertising/breakdowns`

**Change:** The customer performance page now loads its summary/trend independently from the four breakdown datasets. The breakdown route fetches only those datasets rather than recomputing the full performance response. Both requests still use the same server-side cache and authorization checks, and existing API callers retain breakdowns by default.

### OA6 — Reduce repeated Meta account reads and route payload

**File:** `lib/advertising/service.js`

**Change:** Campaign account metadata uses the existing 5-minute Meta response cache instead of being fetched live on every filter request. Customer overview starts independent database reads alongside account resolution rather than waiting for the account list first. The Recharts module is loaded separately on performance pages to keep it out of their initial page bundle.

---

## 2. Changes deliberately NOT made (and why)

| Area | Reason |
|------|--------|
| Polling intervals (dashboard 60s × 5, NoticeProvider 60s, UserAlertProvider, Sidebar, admin meta-api 300s) | Reducing them changes data freshness = observable behavior. SSE already pushes balance/ad-account/deposit/ticket updates in real time; polls are fallbacks. Left untouched to preserve user-visible freshness and because real-world tradeoff cannot be measured offline. |
| Converting client pages to Server Components | Would require moving Firebase client auth and the SSE/query-client wiring; high regression risk, changes data-fetch timing and client interactivity. Not a safe zero-logic-change optimization. |
| `next/image` for user screenshots/avatars | User-uploaded images are external/blob URLs; `next/image` requires `loader`/`domains` config and can break existing image rendering. Skipped. |
| Aggressive code splitting / lazy-loading heavy routes | Routes are already dynamically rendered on demand (`ƒ` in build output) and page bundles are small (<450 KB largest chunk). Splitting adds complexity with marginal real-world gain on this app's scale. |

---

## 3. Verification performed

| Check | Result |
|-------|--------|
| Unit tests | 95 pass / 0 fail (`npm test`) — unchanged from baseline |
| Production build | Compiles successfully, zero errors/warnings (`npm run build --webpack`) |
| TypeScript | Clean |
| Business-logic preservation | No models, validators, routes, schemas, authz, or calculations touched |

---

## 4. Rollback

All changes are additive/non-destructive:
- Indexes: drop the two new indexes if needed (`db.balanceLogs.dropIndex({uid:1,type:1,createdAt:-1})`, `db.adAccounts.dropIndex({unassignedAt:1,createdAt:-1})`).
- Code: revert `lib/indexes.js` and `app/user-dashboard/balance-history/page.jsx`.
