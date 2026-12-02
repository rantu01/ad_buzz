# Performance Audit — Ad Buzz

**Date:** 2026-12-02  
**Auditor:** Kilo (Senior Full-Stack Performance Engineer)  
**Scope:** Entire `ad-buzz` Next.js 16 application (App Router, React 19, MongoDB 7, Firebase Auth, Meta Graph API v22.0, WhatsApp Cloud API).  
**Constraint:** Zero business-logic change. All observations below are implementation-level; none alter pricing, balances, authz, status transitions, API contracts, or schemas.

---

## 1. Methodology

- Read full source tree: `app/`, `lib/`, `scripts/`, `tests/`, `docs/`, `next.config.mjs`, `package.json`.
- Identified all API routes (~100), server/client page components, hooks, models, and SSE/polling paths.
- Ran the unit test suite (baseline) and the production build (`next build --webpack`) to confirm the app compiles and all 95 tests pass before any change.
- Real-world Core Web Vitals / API latency / DB query timings could NOT be measured live (no deployed environment with traffic available in this session). Measurements below are therefore build/test baseline plus static code-analysis findings; real-world measurement is recommended after deploy (see `remaining_bottlenecks.md`).

---

## 2. What is already performant (no action needed)

| Area | Observation |
|------|-------------|
| DB connections | Single pooled `MongoClient` on `globalThis` reused across all route bundles (`lib/mongodb.js:14`). No repeated connections. |
| Meta settings cache | `getMetaSettings()` cached per-process 10s TTL, invalidated on write (`lib/metaSettingsModel.js:11-25`). |
| SSE | One multiplexed `EventSource` per uid per tab, union of channels (`lib/sseManager.js`, `app/Component/Hooks/useSSE.js`). Frees browser connection pool. |
| Projections | All hot read paths project only required fields (`lib/projections.js`). |
| Parallel queries | `Promise.all` used for independent reads (`reportService.js`, `metaApiService.fetchAdAccountsFromBM`, `depositModel.getAllDeposits`). |
| Timeouts | Meta Graph calls go through `fetchWithTimeout` (default 30s, capped 300s) (`lib/httpUtil.js`). |
| Bulk writes | `initializeUnorderedBulkOp` for ad-account batch updates and meta-account upserts (`adAccountModel.js`). |
| Memo | `React.memo` already applied to chat bubbles, reactions, participant avatar, internal-conversation items. |
| Indexes | `lib/indexes.js` already defines ~50 indexes covering most hot collections. |
| Build | Next.js 16 production build compresses + tree-shakes automatically; `npm run build` compiles cleanly. |

---

## 3. Identified bottlenecks (ranked by estimated real-world impact)

### B1 — Missing compound indexes (MongoDB) — HIGH impact on read latency

**Location:** `lib/indexes.js`

**Why slow:**
- `getBalanceLogs({ uid, type, ... })` (`lib/balanceLog.js:28`) filters by `uid` + `type`, sorts by `createdAt -1`. Existing indexes cover `{uid, createdAt}` and `{type, createdAt}` separately, but no single index covers the combined equality + sort, so MongoDB filters one dimension in-memory or does an in-memory sort on large result sets.
- `getAllAdAccounts(includeUnassigned)` (`lib/adAccountModel.js:14`) filters `{unassignedAt: null}`, sorts `{createdAt: -1}`. Only a single-field `{unassignedAt: 1}` index exists; the sort is not covered.

**Affected routes:** `/api/user/balance-logs`, `/api/admin/ad-accounts`, admin ad-account listings.

### B2 — Client-side list re-renders on poll-driven refetches — MEDIUM impact on UI responsiveness

**Location:** `app/user-dashboard/page.jsx` (dashboard), `app/user-dashboard/balance-history/page.jsx`

**Why slow:**
- The dashboard mounts 5 `tanstack-query` queries, each with `refetchInterval: 60000` (every 60s): dashboard, deposits, ad-accounts, balance-logs, support-tickets, ad-account-requests. On every poll the whole page re-renders, including the ad-account rows, deposit rows, and activity list, even when the underlying rows are unchanged.
- `balance-history/page.jsx` re-renders its entire `logs.map()` table on every page/filter/loading state change.

**Affected routes:** `/user-dashboard`, `/user-dashboard/balance-history`.

### B3 — Frequent client polling — MEDIUM impact on network/battery

**Location:** Multiple client components.

| Component | Poll interval | Calls |
|-----------|--------------|-------|
| `user-dashboard/page.jsx` | 60s × 5 queries | dashboard, deposits, ad-accounts, balance-logs, tickets, requests |
| `app/Component/Notices/NoticeProvider.jsx` | 60s | `/api/notices/counts` + `/api/notices` |
| `app/user-dashboard/components/UserAlertProvider.jsx` | POLL_MS (60s) | dashboard + tickets + notifications read |
| `app/user-dashboard/components/Sidebar.jsx` | on mount + interval | `/api/user/chat/unread` |
| `app/(admin)/admin/meta-api/page.jsx` | 300s | meta-accounts refresh |

**Note:** SSE already covers real-time balance/ad-account/deposit/ticket updates; polls act as fallbacks. Reducing intervals changes data freshness (observable behavior), so it was deliberately left untouched in this pass (see risk note).

### B4 — Unoptimized `` tags — LOW impact on LCP / bandwidth

**Location:** Multiple pages use `` (not `next/image`) for avatars, logos, screenshots, payment proofs. Several lack `loading="lazy"` / `decoding="async"` on below-the-fold decorative images.

### B5 — `initializeIndexes()` called on every read — LOW overhead

**Location:** `lib/depositModel.js`, `lib/balanceLog.js`, `lib/reportService.js` call `initializeIndexes()` on every query. It is idempotent (resolves a cached promise after first call) so the steady-state cost is just a promise tick, not a real DB round trip.

---

## 4. Bottlenecks NOT present (ruled out)

- No N+1 queries: hot paths batch/parallelize reads (`depositModel` fetches payment methods once; `reportService.getUserActivityReport` aggregates per-page uids in one query).
- No repeated DB connections: single pooled client.
- No missing projections: hot read paths project required fields.
- No synchronous blocking ops in hot paths; Meta calls use timeouts.
- No dummy/seed data in production code paths.

---

## 5. Measurements (baseline)

| Metric | Baseline | How measured |
|--------|----------|--------------|
| Unit tests | 95 pass / 0 fail | `npm test` (396 ms) |
| Production build | Compiles successfully, no errors/warnings | `npm run build --webpack` (≈18s) |
| Largest client chunk | 445 KB | `.next/static/chunks/` listing |
| TypeScript | Clean (112 ms) | Part of `next build` |

Real-user metrics (LCP, INP, CLS, TTFB, API latency, DB query ms) require a deployed environment with traffic and were not measurable in this offline session.
