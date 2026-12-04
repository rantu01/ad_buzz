# Remaining Bottlenecks & Recommendations — Ad Buzz

**Date:** 2026-12-02  
**Scope:** Items identified during the audit that were NOT optimized in this pass, with reasons and recommended follow-up.

---

## 1. Deferred: client polling intervals (data-freshness tradeoff)

**Location:**
- `app/user-dashboard/page.jsx` — 5 queries × `refetchInterval: 60000`
- `app/Component/Notices/NoticeProvider.jsx` — `POLL_MS = 60000`
- `app/user-dashboard/components/UserAlertProvider.jsx` — interval `POLL_MS`
- `app/user-dashboard/components/Sidebar.jsx` — `/api/user/chat/unread`
- `app/(admin)/admin/meta-api/page.jsx` — `setInterval(loadMetaAccounts, 300000)`

**Why not optimized:** Reducing these intervals changes how fresh data appears to users (observable behavior). SSE already delivers real-time balance/ad-account/deposit/ticket/notice updates; the polls are fallbacks for when SSE is unavailable. A polling reduction should be decided by product, not assumed.

**Recommendation:** Coordinate with product to lengthen intervals where SSE already covers the event (balance, ad-account, deposit, ticket, notice), keeping one gentle fallback poll (e.g. 5–10 min) for offline recovery. Verify with real-user INP/TTFB before/after.

---

## 2. Deferred: Server Component migration

**Location:** `app/user-dashboard/page.jsx` and other `"use client"` dashboard pages fetch data client-side via `fetch` + `tanstack-query`.

**Why not optimized:** Moving data fetching to Server Components would require reworking Firebase client-auth propagation, the QueryClient SSE wiring, and optimistic UI. It changes data-fetch timing and client interactivity, carrying regression risk beyond a safe zero-logic-change optimization.

**Recommendation:** Evaluate incrementally per route. Start with read-only, non-interactive pages (help center, public settings) where SSR/SSG is safe.

---

## 3. Deferred: `next/image` conversion

**Location:** Multiple pages use `` for avatars, logos, payment screenshots (e.g. `Payment-History/page.jsx:158`, `deposits/page.jsx:343`, `profile/page.jsx:534`).

**Why not optimized:** User-uploaded images are external/blob URLs. `next/image` requires `loader`/`domains`/`remotePatterns` config; misconfiguration breaks existing image rendering. Most images are sub-5KB brand assets above the fold, where lazy-loading can actually hurt LCP.

**Recommendation:** Add `loading="lazy" decoding="async"` only to clearly below-fold decorative images after a LCP audit; keep hero/brand images eager.

---

## 4. Monitoring to add (production)

| Item | Why | Where |
|------|-----|-------|
| MongoDB `explain("executionStats")` on balance-logs and admin ad-accounts | Confirm the new compound indexes are chosen (IXSCAN, no SORT) | Admin health check or one-time script |
| SSE stream count per uid | Detect leaked EventSource connections | `app/Component/Hooks/useSSE.js` + `lib/sseManager.js` `getUidClientCount` |
| Bundle size guard | Prevent regressions as features are added | Add `next-bundle-analyzer` to CI or a `size-limit` step |
| Real-user Web Vitals | Confirm LCP/INP/CLS in production | `web-vitals` library or Vercel Analytics |

---

## 5. Index verification commands (run against real data)

```js
// balance-logs compound index usage
db.balanceLogs.explain("executionStats")
  .find({ uid: "<uid>", type: "deposit" })
  .sort({ createdAt: -1 })
// expect: stage IXSCAN on {uid:1, type:1, createdAt:-1}, no SORT stage

// admin ad-accounts compound index usage
db.adAccounts.explain("executionStats")
  .find({ unassignedAt: null })
  .sort({ createdAt: -1 })
// expect: stage IXSCAN on {unassignedAt:1, createdAt:-1}, no SORT stage
```

If either plan shows `SORT` or `COLLSCAN`, reconsider the index or query shape before shipping to production.

---

## 6. Items ruled out (not bottlenecks)

- Repeated DB connections — single pooled `MongoClient` on `globalThis` (`lib/mongodb.js`).
- N+1 queries — hot paths batch/parallelize reads (`reportService.js`, `depositModel.js`).
- Missing projections — hot read paths project required fields (`lib/projections.js`).
- Missing Meta settings cache — 10s per-process TTL with write invalidation (`lib/metaSettingsModel.js`).
- SSE connection explosion — multiplexed single `EventSource` per uid per tab (`useSSE.js`).
