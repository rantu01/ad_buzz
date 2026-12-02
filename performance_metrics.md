# Performance Metrics — Ad Buzz

**Date:** 2026-12-02  
**Baseline measurements captured before optimization.**  
**Note:** Real-user metrics (LCP, INP, CLS, TTFB), API response times, and MongoDB query execution times require a deployed environment with live traffic and a connected MongoDB Atlas/Firebase backend. These were NOT measurable in this offline session. The metrics below are therefore the offline baseline (unit tests + production build) that can be re-run after any change to confirm no regression.

---

## 1. Offline baseline (this session)

| Metric | Value | Command | Notes |
|--------|-------|---------|-------|
| Unit tests — passed | 95 | `npm test` | 20 suites, 0 failures |
| Unit tests — duration | 396 ms | `npm test` | Pure logic tests, no DB |
| Production build status | Compiled successfully | `npm run build --webpack` | Next.js 16, webpack |
| Build — TypeScript | Clean (112 ms) | Part of build | No type errors |
| Build — static pages | 138 prerendered | Build output | All routes accounted |
| Build — dynamic routes | All server-rendered on demand | Build output | API routes + SSR pages |
| Largest client JS chunk | 445 KB | `.next/static/chunks/` | `3535-f789d9162135301b.js` |
| Second-largest chunk | 223 KB | `.next/static/chunks/` | `3794-cef5038dc7aa126a.js` |
| Framework chunk | 190 KB | `.next/static/chunks/` | `framework-711ef29b...js` |
| Polyfills chunk | 113 KB | `.next/static/chunks/` | `polyfills-42372ed...js` |
| Main chunk | 132 KB | `.next/static/chunks/` | `main-52201a92...js` |

## 2. Post-optimization verification

| Metric | Value | Change vs baseline |
|--------|-------|--------------------|
| Unit tests — passed | 95 | Unchanged (0 regressions) |
| Unit tests — duration | 334 ms | -62 ms (noise-level variance) |
| Production build | Compiled successfully, 0 errors/warnings | Unchanged |
| TypeScript | Clean | Unchanged |

## 3. Real-world metrics to capture after deploy (recommended)

These should be measured in a staging/production environment with the real database connected:

| Metric | Tool | Target |
|--------|------|--------|
| LCP (Largest Contentful Paint) | Chrome DevTools / Web Vitals | < 2.5s |
| INP (Interaction to Next Paint) | Chrome DevTools / Web Vitals | < 200ms |
| CLS (Cumulative Layout Shift) | Chrome DevTools / Web Vitals | < 0.1 |
| TTFB (Time to First Byte) | DevTools Network | < 600ms |
| `/api/user/dashboard` response time | API monitoring | < 300ms (cached) |
| `/api/user/balance-logs` query time | MongoDB `explain("executionStats")` | covered index scan, < 100ms |
| `/api/admin/ad-accounts` query time | MongoDB `explain("executionStats")` | covered index scan |
| MongoDB connection pool usage | `db.serverStatus().connections` | stable, no growth |
| SSE open streams per tab | `getClientCount()` / `getUidClientCount()` | 1 per uid |

**How to verify the new indexes are used:**
```js
db.balanceLogs.explain("executionStats").find({ uid: "...", type: "deposit" }).sort({ createdAt: -1 })
// expect stage: IXSCAN on {uid:1, type:1, createdAt:-1}, no SORT stage
db.adAccounts.explain("executionStats").find({ unassignedAt: null }).sort({ createdAt: -1 })
// expect stage: IXSCAN on {unassignedAt:1, createdAt:-1}
```

## 4. Measurement caveat

Because no live server/traffic was available, "before vs after" real-world numbers cannot be claimed. The only defensible claims are: (a) all 95 tests still pass, (b) the production build compiles cleanly with no new errors, and (c) the added indexes are covered-index candidates for the identified query patterns (to be confirmed with `explain()` against real data).
