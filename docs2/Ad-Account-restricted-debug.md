# Meta Ad Account Restriction — Full Technical Investigation & Root Cause Analysis

**Project:** AdBuzz (`ad-buzz`)  
**Repository Branch at Investigation:** `perf/advertising-module` (HEAD `971eefb`)  
**Investigation Date:** 2026-12-14  
**Report Type:** Read-Only Technical Investigation & Remediation Handoff (No source code or production data modified)

---

## 1. Executive Summary

We investigated the **Ad Account Restricted** enforcement notice (*"It looks like this account was created or used with an automation that doesn't follow our rules. This goes against our Advertising Standards on account integrity..."*) across the entire AdBuzz codebase, Git commit history, and read-only operational database logs (`syncLogs`, `metaSyncState`, `adAdvertisingSyncLogs`, `balanceLogs`, `metaAdAccounts`, `syncLocks`).

### Summary of Investigation Results

1. **No Browser Automation or Ad-Creation Bots Exist:** AdBuzz does **not** use Puppeteer, Playwright, Selenium, browser-click simulation, or automated campaign/ad-set/ad creation APIs. The only Meta write operations in the entire codebase are:
   - Account spend-cap updates (`POST /act_{id}` with `{ spend_cap }`) triggered by top-up or admin edit routes.
   - Campaign status toggles (`POST /{campaignId}` with `{ status: "ACTIVE" | "PAUSED" }`) triggered explicitly from UI toggles with SweetAlert2 confirmation dialogs.
2. **Confirmed High-Volume Automated Meta API Activity & Rate-Limit Exhaustion:** The application **does** run aggressive, unthrottled background Meta API polling and batch fan-out without user interaction:
   - `startAutoMetaFetch()` (`lib/autoMetaFetch.js`) is invoked at module top-level across 5 API routes and runs an infinite recursive `setTimeout` loop (`2.5–5 min` interval) plus an immediate `startup` reconcile.
   - Every successful `runFullReconcile()` automatically triggers `warmAdminOverviewLedger()`, which on startup or every 12 hours (and incrementally every ~5 minutes) fans out across **all 467 Meta ad accounts** with up to 3 Graph Batch calls per account (~930–1,400+ Graph sub-requests).
   - **Live DB Evidence:** At `2026-12-14T04:07:04.194Z`, `syncLogs` recorded `[Auto-fetch] Reconcile failed: Meta API error: Application request limit reached` (Meta Error Code 4), followed by 4 consecutive Meta failures (`04:11:54Z` to `04:19:36Z`).
3. **Confirmed Rate-Limit Detection & Backoff Failures:**
   - Neither `lib/metaSyncState.js` nor `lib/advertising/errors.js` parses Meta's `x-business-use-case-usage` header, causing `metaSyncState.lastUsagePct` to report `0` immediately prior to hitting Meta's app limit.
   - `lib/advertising/errors.js` (`classifyMetaError`) fails to classify Meta Error Code `4` (`Application request limit reached`) and Code `17` (`User request limit reached`) as `rate_limit`, and `lib/advertising/metaClient.js` **retries even `rate_limit` errors** (up to 2 retries at 1.5s/3s intervals).
   - Backoff state is split between MongoDB (`metaSyncState` for `metaApiService`/`autoMetaFetch`) and an isolated module-local `Map` (`lib/advertising/errors.js`), so a rate-limit block in one subsystem does not pause the other.
4. **Confirmed Spend-Cap & Top-Up Anomalies (Historical 100× Bug + Concurrency Races + Float Artifacts):**
   - Between `2026-12-06T15:45:56Z` (commit `b99a17c`) and `2026-12-09T18:28:53Z` (commit `d573a81`), `updateSpendCap()` multiplied dollar amounts by `100` (`dollarsToMetaSpendCapCents`) before calling `POST /act_{id}`. Because Meta's Ad Account `spend_cap` write parameter accepts major currency units (while `GET` returns minor units), this caused **100× spend-cap inflation per top-up** on accounts touched by that build. Live DB records confirm `act_1186557530328060` jumped from `$400` → `$40,000` → `$4,000,400` → `$400,040,819` across rapid `$1–$2` top-ups and is now `accountStatus: 2` (Disabled), `disableReason: 1`.
   - Current top-up routes still lack per-account distributed locks and idempotency keys, read potentially stale `metaAdAccounts` cache (`spendCap`), and pass unrounded IEEE-754 floats (e.g., `92.75999999999999`) to Meta. Live DB logs show same-account rapid top-ups (e.g., 13s apart with identical `previousBudget`).
5. **Critical Missing Authorization on Admin Meta Write Routes:**
   - `app/api/admin/ad-accounts/route.js` (`GET`, `POST`, `PATCH`—which calls `updateSpendCap()` on Meta—and `DELETE`), `app/api/admin/meta-api/route.js`, `app/api/admin/meta-api/sync/route.js`, and `app/api/user/ad-accounts/top-up/route.js` (missing `account.uid === uid` check) have severe authentication/authorization gaps that allow unauthenticated or unauthorized callers to trigger Meta API writes or syncs.
6. **Multi-Environment Token/DB Sharing:**
   - Local development/diagnostic environments (`.env` pointing to the shared `ad_buzz` MongoDB and Meta token in `metaSettings`) and production servers share the same Meta App, Access Token, and Business Manager, amplifying request concurrency and causing inconsistent behavior across deployments (confirmed by `b99a17c` vs production logs on Dec 6–9).

---

## 2. Project Architecture Overview

AdBuzz is a **Next.js 16 (App Router)** + **React 19** + **MongoDB 7 (native driver)** + **Firebase Auth** application. Its Meta integration is split across **two distinct subsystems** plus a small WhatsApp Cloud API utility, all sharing or depending on MongoDB configuration collections.

### 2.1 Meta Integration Subsystems & Modules

| Subsystem | Key Modules | Responsibility | Graph API Version & Auth |
|---|---|---|---|
| **1. Core Ad Account & Top-Up Sync** | `lib/metaApiService.js`, `lib/autoMetaFetch.js`, `lib/metaSettingsModel.js`, `lib/metaSyncState.js`, `lib/syncMath.js`, `lib/metaEvents.js`, `lib/adAccountModel.js`, `lib/accountMath.js`, `lib/prepaid.js`, `lib/httpUtil.js`, `lib/webhookAuth.js` | Fetches owned/client BM ad accounts, syncs monthly account insights, updates `spend_cap` on top-up/edit, reconciles changes on a background timer, processes Meta webhooks, pushes SSE updates | `https://graph.facebook.com/v22.0` using `metaSettings._id="global".accessToken` |
| **2. Advertising Management Module** | `lib/advertising/metaClient.js`, `lib/advertising/service.js`, `lib/advertising/ledger.js`, `lib/advertising/ledgerMath.js`, `lib/advertising/cache.js`, `lib/advertising/models.js`, `lib/advertising/credentials.js`, `lib/advertising/errors.js`, `lib/advertising/constants.js`, `lib/advertising/http.js`, `lib/advertising/creative.js`, `lib/advertising/dateRange.js` | Serves customer & admin Advertising dashboards (Overview, Campaigns/AdSets/Ads, Performance, Breakdowns, Creative Preview, Assignments, Sync Logs) and campaign `ACTIVE`/`PAUSED` toggling | `https://graph.facebook.com/{META_API_VERSION \|\| v22.0}` via `credentials.js` → `metaApiService.getAccessToken()` |
| **3. Media Proxy & WhatsApp** | `app/api/advertising/video-proxy/route.js`, `app/api/admin/advertising/video-proxy/route.js`, `lib/whatsappService.js`, `lib/whatsappSettingsModel.js` | Proxies Meta CDN creative videos (appending `access_token` fallback) and sends WhatsApp deposit notifications | `graph.facebook.com/v22.0` (WhatsApp uses separate `whatsappSettings` token) |

### 2.2 MongoDB Collections Involved in Meta Operations

| Collection | Purpose | Live State / Observed Notes |
|---|---|---|
| `metaSettings` | Single `_id: "global"` doc holding `accessToken`, `appId`, `appSecret`, `businessManagerId`, `autoSyncEnabled` | Single shared token for all Meta Marketing API calls |
| `metaAdAccounts` | Snapshot of Meta ad accounts (`metaAccountId`, `spendCap`, `amountSpent`, `balance`, `accountStatus`, `disableReason`, `prepaidBalance`, `fingerprint`) | 467 accounts observed (`310` Active, `152` Disabled, `5` Unsettled/Inactive) |
| `adAccounts` | Local assigned/unassigned ad accounts (`uid`, `spendCap`, `spent`, `status`, `syncStatus`, `syncSource`) | 534 docs (`211` `syncSource: null`, `323` `syncSource: "admin_topup"`) |
| `metaSyncState` | Tracks `_id: "bm_ad_accounts"` rate usage, `backoffUntil`, `lastFullReconcileAt` | Observed `backoffUntil` & `lastRateLimitAt` from Code 4 hit |
| `syncLocks` | Mutex locks (`meta_sync`, `auto_meta_sync`) & `manual:*` throttle timestamps | Used by `metaApiService` / `autoMetaFetch` only |
| `syncLogs` | Capped to last 15 entries (`MAX_SYNC_LOGS = 15`) for core sync & auto-fetch | Recorded `Application request limit reached` & unexpected errors |
| `webhookEvents` | 24h TTL deduplication collection for `/api/meta/webhook` | `0` documents observed (webhooks inactive or unused) |
| `balanceLogs` | Financial ledger including `type: "ad_account_topup"` | 890 top-ups in past 14 days |
| `adAdvertisingCache` | TTL-cached Meta responses & `overview:daily-ledger:v1` | `5,883` entries observed |
| `adAdvertisingSyncLogs` | Audit trail for advertising actions (`campaign_status`, `connection_test`) | `1` entry observed (`2026-12-09`) |
| `adAdvertisingSettings` | UI settings (`syncFrequency`, `maxRequestsPerMinute`, `cacheTtlMinutes`, `refreshOnMount`) | `syncFrequency: "manual"`, `maxRequestsPerMinute: 60` (unwired/ignored) |

---

## 3. Complete Meta API Execution Flow

Every execution path from frontend/triggers through backend routes to Meta Graph API is mapped below.

```mermaid
flowchart TD
    subgraph Triggers["Triggers & Callers"]
        UI_AdminTopup["Admin Top-Up UI / Ad Accounts Page"]
        UI_UserTopup["Customer Ad Accounts Page"]
        UI_Adv["Admin & Customer Advertising Pages"]
        UI_MetaAdmin["Admin Meta API Settings Page"]
        Cron["External Cron /api/cron/*"]
        Webhook["Meta Webhook /api/meta/webhook"]
        ModuleLoad["Module Top-Level Load (5 API Routes)"]
    end

    subgraph Backend["Next.js App Router API Routes"]
        R_AdminTopup["POST /api/admin/ad-accounts/top-up"]
        R_UserTopup["POST /api/user/ad-accounts/top-up"]
        R_AdminPatch["PATCH /api/admin/ad-accounts (NO AUTH!)"]
        R_UserRefresh["POST /api/user/ad-accounts/refresh"]
        R_MetaSync["POST /api/admin/meta-api/sync (NO AUTH!)"]
        R_MetaPut["PUT /api/admin/meta-api (NO AUTH!)"]
        R_AdvOverview["GET /api/advertising/overview & /admin/..."]
        R_AdvCamp["GET /api/.../campaigns, performance, breakdowns, creative"]
        R_CampStatus["POST /api/.../campaigns/status"]
        R_CronFetch["POST /api/cron/meta-fetch"]
        R_CronSync["POST /api/cron/sync"]
    end

    subgraph CoreSvc["Core & Advertising Services"]
        S_AutoFetch["lib/autoMetaFetch.js: startAutoMetaFetch / runFullReconcile / requestPrioritySync"]
        S_MetaApi["lib/metaApiService.js: updateSpendCap / fetchAdAccountsFromBM / syncAllAdAccounts"]
        S_Ledger["lib/advertising/ledger.js: warmAdvertisingOverviewLedger / fetchRangeDirectBatch"]
        S_MetaClient["lib/advertising/metaClient.js: graphRequest / graphBatch / updateCampaignStatus"]
    end

    subgraph MetaAPI["Meta Graph API v22.0"]
        M_WriteCap["POST /act_{id} {spend_cap}"]
        M_WriteCamp["POST /{campaignId} {status}"]
        M_ReadBM["GET /{bmId}/owned_ad_accounts & client_ad_accounts"]
        M_ReadAcct["GET /act_{id} & /me/adaccounts"]
        M_ReadInsights["GET /act_{id}/insights & Batch POST /"]
    end

    UI_AdminTopup --> R_AdminTopup --> S_MetaApi --> M_WriteCap
    UI_UserTopup --> R_UserTopup --> S_MetaApi
    UI_AdminTopup --> R_AdminPatch --> S_MetaApi
    UI_UserRefresh --> R_UserRefresh --> S_AutoFetch
    UI_MetaAdmin --> R_MetaSync --> S_AutoFetch
    UI_MetaAdmin --> R_MetaSync --> S_MetaApi
    UI_MetaAdmin --> R_MetaPut --> S_MetaApi
    Cron --> R_CronFetch --> S_AutoFetch
    Cron --> R_CronSync --> S_MetaApi
    Webhook --> S_AutoFetch
    ModuleLoad --> S_AutoFetch

    S_AutoFetch --> S_MetaApi --> M_ReadBM
    S_AutoFetch --> S_MetaApi --> M_ReadAcct
    S_AutoFetch -->|After every full reconcile| S_Ledger --> S_MetaClient --> M_ReadInsights
    S_MetaApi -->|syncAllAdAccounts| M_ReadInsights
    UI_Adv --> R_AdvOverview --> S_Ledger
    UI_Adv --> R_AdvCamp --> S_MetaClient --> M_ReadInsights
    UI_Adv --> R_CampStatus --> S_MetaClient --> M_WriteCamp
```

### 3.1 Frontend-to-Backend-to-Meta Mapping Table

| User / System Action | Frontend File | Backend Route | Service Function | Meta Graph Endpoint |
|---|---|---|---|---|
| **Customer Top-Up** | `app/user-dashboard/ad-account/page.jsx` (`handleTopUp`, L239) | `POST /api/user/ad-accounts/top-up` | `updateSpendCap()` (`lib/metaApiService.js:305`) | `POST /v22.0/act_{id}` `{ spend_cap }` |
| **Admin Top-Up** | `app/(admin)/admin/ad-accounts-topup/page.jsx` (L119) & `ad-accounts/page.jsx` (L230) | `POST /api/admin/ad-accounts/top-up` | `updateSpendCap()` (`lib/metaApiService.js:305`) | `POST /v22.0/act_{id}` `{ spend_cap }` |
| **Admin Edit Account** | `app/(admin)/admin/ad-accounts/page.jsx` (`updateAccount`, L129) | `PATCH /api/admin/ad-accounts` | `updateSpendCap()` if `spendCap`/`budget` set | `POST /v22.0/act_{id}` `{ spend_cap }` |
| **Customer Single Refresh** | `app/user-dashboard/ad-account/page.jsx` (`handleRefresh`, L351) | `POST /api/user/ad-accounts/refresh` | `requestPrioritySync()` (`lib/autoMetaFetch.js:291`) | `GET /v22.0/act_{id}` |
| **Admin Fetch BM Accounts** | `app/(admin)/admin/ad-accounts/page.jsx` (L348) & `meta-api/page.jsx` (L103) | `POST /api/admin/meta-api/sync` (`fetch-accounts`) | `runFullReconcile("manual")` | `GET /{bmId}/owned_ad_accounts` + `client_ad_accounts` + ledger warmup |
| **Admin Sync Spend** | `app/(admin)/admin/meta-api/page.jsx` (`handleSyncSpend`, L132) | `POST /api/admin/meta-api/sync` (`sync-spend`) | `syncAllAdAccounts()` (`lib/metaApiService.js:338`) | Sequential `GET /act_{id}/insights` per account |
| **Campaign Pause/Enable** | `app/(admin)/admin/advertising/campaigns/page.jsx` (L90) & `user-dashboard/advertising/campaigns/page.jsx` (L98) | `POST /api/admin/advertising/campaigns/status` & `POST /api/advertising/campaigns/status` | `updateCampaignStatus()` (`lib/advertising/metaClient.js:741`) | `POST /v22.0/{campaignId}` `{ status }` |
| **Advertising Overview** | `admin/advertising/overview/page.jsx` & `user-dashboard/advertising/overview/page.jsx` | `GET /api/.../advertising/overview` | `getAdminOverview*`, `getCustomerOverview*`, `warmAdminOverviewLedger` | Batch `POST /v22.0/` (`insights`, `breakdowns`, `campaigns`) |
| **Campaigns / Perf / Preview** | `CampaignTable.jsx`, `CreativePreviewModal.jsx`, `performance/page.jsx` | `GET /api/.../advertising/{campaigns,performance,breakdowns,creative}` | `getCampaignView`, `getPerformanceView`, `getAdCreativeView` | `GET /act_{id}/{campaigns,adsets,ads,insights}`, Batch creative assets |
| **Test Meta Connection** | `admin/meta-api/page.jsx` & `admin/advertising/integration/page.jsx` | `PUT /api/admin/meta-api`, `POST .../sync`, `POST .../integration/test` | `testConnection()` / `testMetaConnection()` | `GET /{bmId}`, `GET /me`, `GET /me/permissions`, `GET /me/adaccounts` |

---

## 4. Automation and Activity Analysis

### 4.1 All Automated / Background Processes Found

1. **In-Process Recursive Auto-Reconciler (`lib/autoMetaFetch.js`)**
   - **Startup trigger:** `startAutoMetaFetch()` immediately executes `runFullReconcile("startup")` (L383) and schedules an endless recursive `setTimeout` chain (`schedule()`, L364–386).
   - **Trigger sites:** Executed unconditionally at **module import time** in 5 route handlers:
     - `app/api/admin/ad-accounts/route.js:15`
     - `app/api/user/ad-accounts/route.js:10`
     - `app/api/events/route.js:9`
     - `app/api/admin/dashboard-summary/route.js:9`
     - `app/api/cron/meta-fetch/route.js:14`
   - **Cadence:** `BASE_RECONCILE_MS = 5 * 60 * 1000` (5 min), shortened to `BASE_RECONCILE_MS / 2` (**2.5 minutes**) + `0–20s` jitter whenever the previous pass detected any change (`created`, `updated`, or `deleted` > 0, L91–93). Because active ad accounts continuously change `amountSpent`, `hadActivity` is almost always `true` during active hours, locking the loop to **~2.5–5 minute intervals**.
   - **Ignores UI toggles:** Does **not** check `metaSettings.autoSyncEnabled` or `adAdvertisingSettings.syncFrequency` (`"manual"`).

2. **Automatic Post-Reconcile Advertising Ledger Warmup (`lib/autoMetaFetch.js:272` → `lib/advertising/ledger.js:409`)**
   - Every successful `runFullReconcile()` invokes `void warmAdminOverviewLedger({ incrementalOnly: reason !== "startup" })`.
   - On `startup` (every server restart/cold boot) or every `12 hours` (`LEDGER_FULL_REBUILD_MS`), `buildFullLedger(accounts)` runs `fetchLedgerSlice()` across all `getAdminAccounts()` (467+ accounts).
   - On subsequent scheduled passes (`incrementalOnly: true`), whenever `isLedgerStale(existing)` is true (`>= 5 min`, matching `DEFAULT_CACHE_TTL_MS`), `refreshRecentLedger()` runs `fetchLedgerSlice()` for all active accounts (`accountStatus === 1`, ~310 accounts) plus any accounts with spend in the last 14 days.
   - Each account in `fetchLedgerSlice()` generates **3 Meta sub-requests** (`daily insights`, `publisher_platform breakdown insights`, and `campaigns?fields=id&limit=1&summary=total_count`), executed via `graphBatchPaged` / `graphBatch` (chunks of 50, `concurrency: 4`).
   - **Volume Impact:** A single startup warmup issues **~1,400+ Graph sub-requests**; each 5-minute incremental warmup issues **~930+ Graph sub-requests**.

3. **Background `after()` Refreshes in Overview Routes (`app/api/advertising/overview/route.js`, `app/api/admin/advertising/overview/route.js`)**
   - When `section=summary` detects a stale ledger (`> 5 min`), it triggers `after(async () => refreshCustomerOverviewInBackground / refreshAdminOverviewInBackground)` (L24–31).
   - Additionally, if `!hasDailyOverviewLedger()` or `input.refresh` is true on admin overview, `after()` triggers `warmAdminOverviewLedger()` **in addition to** the `fetchRangeDirectBatch()` just run by `getAdminOverview()`—causing a double Meta fan-out on cold/refresh requests.

4. **Priority Sync Queue (`lib/autoMetaFetch.js:291–358`)**
   - Triggered by `/api/meta/webhook`, `/api/user/ad-accounts/refresh`, and `/api/admin/meta-api/sync` (`refresh-account`).
   - Coalesces account IDs into an in-memory `Set`, drains in batches of up to 5 accounts sequentially with a `15s` minimum gap (`PRIORITY_MIN_GAP_MS`).
   - **Bug in `drainPriorityQueue` (L303–306):** If called within `15s` of `lastPriorityAt`, it schedules `setTimeout(() => { priorityRunning = false; void drainPriorityQueue(); }, 15000)`, which resets `priorityRunning = false` unnecessarily (though `priorityRunning` was already false at L303). More importantly, `lastPriorityAt` is only updated after each account succeeds, so a failing queue could drain repeatedly.

5. **Frontend Polling (`app/user-dashboard/page.jsx`)**
   - `refetchInterval: 60000` on 5 queries (L417, L442, L456, L470, L482), hitting `/api/user/ad-accounts`, `/api/user/dashboard`, `/api/user/deposit`, `/api/user/balance-logs`, `/api/user/support-tickets`. While `/api/user/ad-accounts` reads MongoDB rather than Meta directly, every hit ensures `startAutoMetaFetch()` is initialized on the serving Node process.

6. **Confirmed Absent Risk Patterns**
   - **No browser/UI simulation:** No Puppeteer, Playwright, Selenium, or headless browser automation anywhere in `package.json` or source files.
   - **No automatic campaign/ad creation or automatic status flipping:** No code automatically creates campaigns, ad sets, ads, or ad accounts on Meta, and no code automatically pauses/enables campaigns or auto-tops-up spend caps (despite `README.md` mentioning *"auto-update Spend Cap at 95% utilization"*, **no such auto-top-up code exists** in the repository).

---

## 5. API Request Pattern Analysis

### 5.1 Request Volume & Burst Profile

| Operation | Meta API Calls Issued | Concurrency | Frequency / Trigger |
|---|---|---|---|
| `fetchAdAccountsFromBM()` | `2` paginated edges (`owned_ad_accounts` + `client_ad_accounts`, 100/page → ~10 calls for 467 accounts) | `Promise.all` (2 concurrent streams) | Every 2.5–5 min (`autoMetaFetch`) + startup + manual + cron |
| `warmAdminOverviewLedger` (Full) | `3 × N` sub-requests (~1,401 sub-requests for 467 accounts → ~28–30 Batch POSTs, plus pagination rounds) | `concurrency: 4` Batch POSTs (`50` sub-requests each) | Every server startup + every 12h + cold overview |
| `warmAdminOverviewLedger` (Incremental) | `3 × Active` sub-requests (~930 sub-requests for 310 active accounts → ~19 Batch POSTs) | `concurrency: 4` Batch POSTs | Every ~5 min following `runFullReconcile` |
| `syncAllAdAccounts()` | `1 × Assigned` (`GET /act_{id}/insights`) sequentially (~200–500 calls) | Sequential loop | Manual "Sync Spend Data" or `/api/cron/sync` |
| `getAdminOverview` (`?refresh=1`) | `fetchRangeDirectBatch` (~1,401 sub-requests) **PLUS** `after()` `warmAdminOverviewLedger` (~930–1,400 sub-requests) | `concurrency: 4` Batch POSTs | Single admin click on Refresh |
| `getPerformanceView` (cold) | `7` Graph calls (`summary`, `series`, `prevSummary`, `4 × breakdowns`) | `Promise.all` | Customer/Admin Performance page |
| `getAdPreviewData` (cold) | `2` sequential Graph calls + `1` Batch POST (up to 6 optional objects) | Sequential then Batch | Opening Creative Preview modal |

### 5.2 Retry, Timeout, and Rate-Limit Handling Defects

1. **Missing `x-business-use-case-usage` Parsing (`lib/metaSyncState.js:51`, `lib/advertising/errors.js:26`)**
   - Both `recordRateUsage()` and `noteUsage()` only read `x-app-usage` and `x-ad-account-usage`.
   - Meta Business Manager and Marketing API endpoints heavily report throttling via **`x-business-use-case-usage`**, which is completely ignored. As a result, `metaSyncState.lastUsagePct` stayed at `0` in MongoDB right up until Meta returned Code 4 (`Application request limit reached`).

2. **Code 4 & Code 17 Not Classified as Rate Limits in `lib/advertising/errors.js`**
   - `classifyMetaError()` (`lib/advertising/errors.js:55`) only checks `status === 429 || code === 613 || code === 80004 || /rate limit|throttl|too many calls/i`.
   - Meta's app-level rate limit **Code 4 (`Application request limit reached`)** and user-level **Code 17 (`User request limit reached`)** do not match that regex or code list, so they are misclassified as `type: "api_error"` and do **not** trigger `noteRateLimit()`.

3. **Advertising Client Retries Rate-Limited Requests (`lib/advertising/metaClient.js:91–94, 198–201`)**
   - Both `graphRequest()` and `runBatchChunk()` have:
     ```js
     if ((res.status >= 500 || err.type === "rate_limit") && attempt < 2) {
       await sleep(err.type === "rate_limit" ? 1500 * (attempt + 1) : 400 * Math.pow(2, attempt));
       return graphRequest(... attempt + 1);
     }
     ```
   - Retrying a rate-limited Graph request (or an entire 50-call batch!) after only `1.5s` and `3.0s` directly violates Meta's backoff guidance and amplifies API rejection volume during throttling.

4. **Per-Account `60s` Sleep Loop in `syncAllAdAccounts` (`lib/metaApiService.js:283–285`)**
   - `fetchAdAccountInsights()` checks `if (data.error.code === 613) await new Promise((r) => setTimeout(r, 60000));` and then throws, **without calling `recordRateLimitHit()`** and without aborting the `for (const acc of allAccounts)` loop (`syncAllAdAccounts`, L370). If the app is rate-limited across 300 accounts, `syncAllAdAccounts` sleeps 60s and fires another rate-limited Meta call for every single remaining account!

5. **Disconnected Backoff Stores**
   - `lib/metaSyncState.js` persists `backoffUntil` in MongoDB (`metaSyncState`).
   - `lib/advertising/errors.js` keeps `backoffState` in an in-memory `Map()` (`L14`) that is **neither shared across Next.js route bundles/processes nor synced with MongoDB**.
   - `updateSpendCap()` and `fetchAdAccountInsights()` in `lib/metaApiService.js` do **not** check `getBackoffRemainingMs()` or record usage headers at all.

6. **Duplicate Requests via `fetchAccountsWithFallback` / `fetchSingleAdAccountFromMeta` / `getListPage`**
   - When the token lacks `MANAGE` task permission on an account, `fetchPaginated()` (`L187–192`), `fetchSingleAdAccountFromMeta()` (`L242–245`), and `fetchAccountsWithFallback()` (`lib/advertising/metaClient.js:367–376`) intentionally issue a failing request with `funding_source_details,is_prepay_account` first and then immediately retry with base fields on every pass—doubling requests on permission-restricted accounts.

---

## 6. Campaign, Ad Set and Ad Operations

### 6.1 Read Operations
- Implemented in `lib/advertising/metaClient.js` (`getListPage`, `getCampaigns`, `getAdSets`, `getAds`, `getAdPreviewData`, `getInsights`, `getBreakdown`) and `lib/advertising/service.js`.
- Phase 4 optimization (`getListPage`, L435) bounds list fetches to 1 cursor page (`limit: 25`, max `100`) using `summary=total_count`.

### 6.2 Write Operations (`updateCampaignStatus`)
- **Only write operation:** `updateCampaignStatus(campaignId, status)` (`lib/advertising/metaClient.js:741–750`) sends `POST /v22.0/{campaignId}` with `{ status: "ACTIVE" | "PAUSED" }`.
- **Callers:**
  - `POST /api/advertising/campaigns/status` (customer)
  - `POST /api/admin/advertising/campaigns/status` (staff with `MANAGE_AD_ACCOUNTS`)
- **UI Protection:** Both `admin/advertising/campaigns/page.jsx` (L90–105) and `user-dashboard/advertising/campaigns/page.jsx` (L98–122) prompt with a SweetAlert2 confirmation modal and disable the individual row toggle via `busyId`. Bulk checkboxes exist in `CampaignTable.jsx` (`selected` state), but no bulk status action exists.
- **Confirmed Authorization Defect (Cross-Account Campaign IDOR):**
  - In `app/api/advertising/campaigns/status/route.js` (L18–27), `assertCustomerAccount(auth.uid, accountId)` verifies that the customer owns `accountId`, **but `updateCampaignStatus(campaignId, status)` executes `POST /{campaignId}` using the global BM token without verifying that `campaignId` belongs to `accountId`**. A customer could supply any `campaignId` within the Business Manager and pause/enable another customer's campaign.
- **No Rate-Limit / Audit Detail Gap:**
  - `POST /api/.../campaigns/status` has no per-user or per-campaign server-side throttle (unlike `manual:account:*` on refresh), so rapid programmatic POSTs could toggle a campaign repeatedly.

---

## 7. Top-up and Spend Cap Analysis

### 7.1 Execution Flow (Customer & Admin Top-Up)

```mermaid
sequenceDiagram
    participant UI as Top-Up Modal (UI)
    participant API as POST /api/{user\|admin}/ad-accounts/top-up
    participant DB as MongoDB (users, adAccounts, metaAdAccounts, balanceLogs)
    participant Meta as Meta Graph API (POST /act_{id})

    UI->>API: { accountId, amount } (+ Bearer token)
    API->>DB: Read adAccounts(_id) + metaAdAccounts(metaAccountId)
    Note over API,DB: NO lock, NO idempotency key, reads cached spendCap!
    API->>API: previousBudget = metaAdAccounts.spendCap || adAccounts.spendCap
    API->>API: newBudget = previousBudget + topUpAmount (unrounded float!)
    API->>Meta: POST /v22.0/act_{id} { spend_cap: newBudget }
    alt Meta fails
        Meta-->>API: Error -> abort (no wallet/DB write)
    else Meta succeeds
        Meta-->>API: { success: true }
        API->>DB: (User only) users.$set availableBalance (NON-ATOMIC!)
        API->>DB: adAccounts.$set spendCap = newBudget
        API->>DB: metaAdAccounts.$set spendCap = newBudget
        API->>DB: balanceLogs.insertOne(ad_account_topup)
    end
```

### 7.2 Specific Findings in Top-Up & Spend Cap Logic

1. **Historical 100× Spend-Cap Multiplication Bug (`b99a17c` → `d573a81`) — CONFIRMED IN LIVE DB**
   - On `2026-12-06T15:45:56Z` (commit `b99a17c`), `updateSpendCap()` was changed to call `dollarsToMetaSpendCapCents(newCapInDollars)` (`Math.round(amount * 100)`).
   - **API Fact:** In Meta's Ad Account endpoint, `GET /act_{id}?fields=spend_cap` returns minor units (cents, divided by `100` on read in `lib/metaApiService.js:154`), whereas `POST /act_{id}` `{ spend_cap }` accepts **major currency units (dollars)**.
   - Passing `amount * 100` to `POST /act_{id}` caused Meta to set the spend cap **100× higher** than intended on every top-up executed on that code.
   - **Live DB Proof (`balanceLogs` + `metaAdAccounts`):**
     - `act_1186557530328060` had `newBudget: 400` at `2026-12-06T15:45:17Z`.
     - After `b99a17c`, a `$1` top-up at `15:58:41Z` synced back from Meta as `40,000` (`400 * 100`).
     - Subsequent `$1–$2` top-ups on Dec 9 (`17:59Z–18:06Z`) inflated it from `40,004` → `4,000,400` → `400,040,600`.
     - On `2026-12-09T18:28:53Z` (commit `d573a81`), the code was reverted to `dollarsToMetaAccountSpendCap` (major units).
     - As of `2026-12-14T03:57:03Z`, `act_1186557530328060` remains in `metaAdAccounts` with `spendCap: 400040819` ($400M), `amountSpent: 366.77`, `accountStatus: 2` (Disabled), `disableReason: 1` (`ADS_INTEGRITY_POLICY`).

2. **Stale Cache Base & Concurrent Top-Up Race Condition**
   - Both `app/api/admin/ad-accounts/top-up/route.js` (L58–61) and `app/api/user/ad-accounts/top-up/route.js` (L43–49) compute `newBudgetDollars` from the cached `metaAdAccounts` / `adAccounts` documents rather than acquiring a per-account mutex and reading the live `spend_cap` from Meta immediately before writing.
   - Two concurrent requests (double-click, retry, or two managers) read the same `previousBudgetDollars`, send two identical/overlapping `POST /act_{id}` calls to Meta, and double-deduct/double-log in MongoDB.
   - **Live DB Evidence:** `balanceLogs` shows 4 `stalePrev` pairs in the past 30 days where consecutive top-ups to the same account had identical `previousBudget`, including `act_3772938439627529` where two `$500` top-ups by `key_manager` occurred **13 seconds apart** (`2026-12-07T03:44:04.960Z` and `03:44:17.857Z`) both starting from `previousBudget: 11452.6`.

3. **Unrounded IEEE-754 Floating-Point Values Sent to Meta**
   - `previousBudgetDollars + topUpAmount` produces binary float artifacts (e.g., `37.76 + 55 = 92.75999999999999`, `3099.55 + 93.28 = 3192.8300000000004`), and `dollarsToMetaAccountSpendCap` (`Number.parseFloat(amount || 0)`) forwards them unrounded in JSON to Meta.
   - **Live DB Evidence:** `22` top-ups in the past 14 days in `balanceLogs` recorded `newBudget` with >2 decimal floating-point artifacts.

4. **Non-Atomic Wallet Deduction & Missing Account Ownership Check in User Top-Up**
   - `app/api/user/ad-accounts/top-up/route.js`:
     - Line 38 queries `{ _id: new ObjectId(accountId) }` **without filtering `uid` or `unassignedAt: null`**, allowing any authenticated user who knows another account's MongoDB `_id` to trigger a Meta `spend_cap` write on that account.
     - Lines 34 and 64–70 perform a non-atomic read-then-`$set` on `users.availableBalance` after Meta succeeds, creating a race condition if a customer submits two concurrent top-ups.
     - No `requestId` / `Idempotency-Key` exists on either top-up endpoint.

5. **Unauthenticated `PATCH /api/admin/ad-accounts` Can Mutate Meta `spend_cap`**
   - `app/api/admin/ad-accounts/route.js` (L187–225) has **no authentication or permission check** (`requireAdmin` is missing). Calling `PATCH` with `{ _id, spendCap }` or `{ _id, budget }` directly executes `updateSpendCap(account.metaAccountId, ...)` against Meta.

6. **Documentation vs. Code Drift (`README.md`)**
   - `README.md` (L153, L166) still documents `spendCap` as stored in cents and claims automatic 95% utilization spend-cap updates, neither of which reflects the current code (`spendCap` is stored in dollars in MongoDB and no 95% auto-top-up exists).

---

## 8. Cron Jobs and Background Workers

| Job / Mechanism | File & Line | Schedule / Trigger | Concurrency / Lock Protection | Risk / Overlap Issues |
|---|---|---|---|---|
| **`startAutoMetaFetch()`** | `lib/autoMetaFetch.js:360` (called by 5 API routes at module load) | Immediate `startup` + recursive `setTimeout` (`2.5–5 min`, up to `20 min`) | `globalThis.__adBuzzAutoMetaScheduler` (single-process only) + MongoDB `syncLocks` (`auto_meta_sync`, TTL 300s) | **HIGH:** No `globalThis` sharing across OS processes/PM2 workers/dev+prod; no minimum-interval check in `runFullReconcile()` after lock release; ignores `autoSyncEnabled`; chains into `warmAdminOverviewLedger()` |
| **`POST /api/cron/meta-fetch`** | `app/api/cron/meta-fetch/route.js` | External HTTP cron (if configured) | `acquireSyncLock("auto_meta_sync", 300)` + `CRON_SECRET` check | **CRITICAL:** `if (!CRON_SECRET) return true` and `.env` has no `CRON_SECRET` → open to public invocation; also calls `startAutoMetaFetch()` at module top-level |
| **`POST /api/cron/sync`** | `app/api/cron/sync/route.js` | External HTTP cron (if configured) | `acquireSyncLock("meta_sync", 300)` + 5-min per-account `lastSyncedAt` cooldown + `autoSyncEnabled` flag | **HIGH:** Unauthenticated when `CRON_SECRET` is unset; sequential loop with 60s sleep on Error 613 |
| **`drainPriorityQueue()`** | `lib/autoMetaFetch.js:301` | Webhook or manual single-account refresh | In-memory `Set` + `PRIORITY_MIN_GAP_MS` (15s), batches of 5 | In-memory only (not coordinated across workers); `setTimeout` resets `priorityRunning` prematurely if throttled |
| **`after()` Overview Warmup** | `app/api/advertising/overview/route.js`, `app/api/admin/advertising/overview/route.js` | Triggered by GET `/overview` when stale or cold | `memState.inFlightBuild` / `inFlightRefresh` (in-memory only) | Fires `warmAdminOverviewLedger` even after `getAdminOverview` already ran `fetchRangeDirectBatch` on `?refresh=1` |
| **Deployment Config (`vercel.json`)** | `vercel.json` | Empty (`{}`) | N/A | No Vercel cron definitions; docs mention Hostinger Node (`npm run start`) |

---

## 9. Authentication and Token Management

### 9.1 Meta Credentials Storage & Usage
- **Single Shared Token:** `metaSettings` (`_id: "global"`) in MongoDB stores `accessToken`, `appId`, `appSecret`, and `businessManagerId`.
- **Caching:** `lib/metaSettingsModel.js` caches `metaSettings` in `globalThis.__adBuzzMetaSettingsCache` for 10 seconds (`SETTINGS_CACHE_TTL_MS`), invalidated on `updateMetaSettings()`.
- **Credential Exposure Check:**
  - `lib/advertising/credentials.js` exposes only `tokenFingerprint` (12-char SHA-256 prefix) and `hasAppSecret` to UI/API responses.
  - `lib/advertising/errors.js` strips URLs (`https?://\S+`) so `access_token` query params are not returned in public errors.
  - **Gap:** `lib/metaApiService.js` passes `access_token` in URL query parameters (`${GRAPH_BASE}/...?access_token=${token}`) across all calls. While `fetchWithTimeout` strips query params on timeout messages, any raw error or proxy/server request log that captures full URLs could expose the token. Meta recommends passing `Authorization: Bearer <token>` header instead of query params.
  - **Gap:** `app/api/advertising/video-proxy/route.js` and `app/api/admin/advertising/video-proxy/route.js` have **no `requireCustomer`/`requireAdmin` authentication check** and allow SSRF-adjacent fetches to any `*facebook*`, `*fbcdn*`, or `*instagram*` hostname, retrying with `access_token` appended!

### 9.2 Internal App Endpoint Authentication Audit (Meta-Adjacent Routes)

| Route | Auth Guard Present? | Finding |
|---|---|---|
| `GET/POST/PATCH/DELETE /api/admin/ad-accounts` | **NO** | **CRITICAL:** Anyone can read all accounts, create/delete DB accounts, or call `PATCH` to trigger `updateSpendCap()` on Meta! |
| `GET/PUT /api/admin/meta-api` | **NO** | **CRITICAL:** Anyone can check Meta config status or overwrite `accessToken`, `appSecret`, `businessManagerId`, and trigger `testConnection()`. |
| `GET/POST /api/admin/meta-api/sync` | **NO** | **CRITICAL:** Anyone can trigger `fetch-accounts`, `refresh-account`, `sync-spend`, or `test-connection` against Meta. |
| `POST/GET /api/cron/meta-fetch` & `/api/cron/sync` | **Conditional (`CRON_SECRET`)** | **HIGH:** `CRON_SECRET` is absent from `.env`; if unset in deployment, endpoints are publicly callable. |
| `POST /api/meta/webhook` | **Conditional (`appSecret`)** | **MEDIUM:** `verifyWebhookSignature` returns `true` when `appSecret` is empty (`lib/webhookAuth.js:8`). |
| `GET/POST /api/user/ad-accounts`, `POST .../refresh`, `PATCH .../rename`, `GET .../history` | **NO Firebase Token Check** | **HIGH:** Trusts client-supplied `uid` without `getAuthenticatedUser(request)`. |
| `POST /api/user/ad-accounts/top-up` | `requireCustomer(request)` | **HIGH:** Verifies Firebase token, but fails to verify `account.uid === auth.uid`. |
| `POST /api/admin/ad-accounts/top-up` | `requireAdmin(request, AD_ACCOUNT_TOPUP_PERMISSIONS)` | Properly authenticated & permission-checked (fixed in `6d359af`). |
| `/api/advertising/*` & `/api/admin/advertising/*` | `requireCustomer` / `requireStaff` | Properly authenticated, except `video-proxy` routes (no auth) and `campaigns/status` (no campaign-to-account ownership check). |

---

## 10. Git History and Regression Analysis

| Commit Hash | Date | Relevant Files & Functions | What Changed | Why Problematic & Classification |
|---|---|---|---|---|
| **`b99a17c`** | `2026-12-06` | `lib/accountMath.js` (`dollarsToMetaSpendCapCents`), `lib/metaApiService.js` (`updateSpendCap`) | Changed `updateSpendCap` payload from `parseFloat(newCapInDollars)` to `Math.round(amount * 100)` | **CONFIRMED CRITICAL REGRESSION:** Multiplied Meta Ad Account `spend_cap` by 100× on every top-up (e.g., `$400` → `$40,000` → `$400M` on `act_1186557530328060`). Reverted 3 days later in `d573a81`. |
| **`d573a81`** | `2026-12-10` | `lib/accountMath.js` (`dollarsToMetaAccountSpendCap`), `lib/metaApiService.js` (`updateSpendCap`) | Reverted `spend_cap` conversion back to `Number.parseFloat(amount || 0)` | Fixed forward 100× inflation, **but** left existing corrupted Meta/DB `spendCap` values in place and did not round IEEE-754 floats (`92.75999999999999`). |
| **`fa53ef9`** | `2026-08-31` | `lib/autoMetaFetch.js`, `app/api/admin/ad-accounts/route.js`, `app/api/user/ad-accounts/route.js`, `app/api/events/route.js`, `app/api/cron/*` | Introduced server-side `startAutoMetaFetch()` invoked at module top-level across multiple routes | **CONFIRMED RISK:** Auto-starts background Meta polling on route import without checking `autoSyncEnabled` or cross-process intervals. |
| **`fba56d8`** | `2026-10-12` | `lib/autoMetaFetch.js`, `lib/metaApiService.js`, `lib/metaSyncState.js`, `lib/syncMath.js`, `app/api/meta/webhook/route.js` | Reworked into adaptive `2.5–20 min` reconcile, SHA-256 fingerprint diff, `recordRateUsage()`, and `runWithReschedule()` | Added good rate-limit guards, **but** omitted `x-business-use-case-usage`, set `60s` backoff on rate limit, and `warmAdminOverviewLedger` was later coupled to every reconcile. |
| **`d5725c6` / `855fd93`** | `2026-11/12` | `lib/advertising/*`, `app/api/advertising/*`, `app/api/admin/advertising/*` | Added the entire Advertising Management module with a second Graph client (`metaClient.js`), `ledger.js`, and `errors.js` | **CONFIRMED RISK:** Created a second Meta client with an isolated in-memory backoff map, rate-limit retry loops, and massive cold-cache/warmup fan-out (~1,656 Graph calls on overview). |
| **`7564128`** | `2026-12-03` | `lib/advertising/service.js` | Bounded Meta concurrency via `boundedMap(items, 6)` and cached overview responses | Reduced peak concurrent burst, **but** cold/refresh admin overview still runs 130s+ of sustained Graph requests across ~467 accounts. |
| **`84119b7` / `9d5ee75`** | `2026-12-04` | `lib/advertising/ledger.js`, `lib/autoMetaFetch.js` (`L272`), `app/api/.../overview/route.js` | Added daily ledger (`overview:daily-ledger:v1`) and hooked `warmAdminOverviewLedger()` directly into `runFullReconcile()` | **CONFIRMED RISK:** Coupled the 5-minute background `autoMetaFetch` loop to a ~930–1,400 sub-request Advertising ledger refresh across all BM accounts. |
| **`6d359af`** | `2026-12-13` | `app/api/admin/ad-accounts/top-up/route.js`, `lib/metaApiService.js` (`updateSpendCap`), `lib/apiAuth.js` | Fixed RBAC on admin top-up and added structured Meta error diagnostics | Positive security fix; exposed that Meta permission errors were occurring during top-ups, while `PATCH /api/admin/ad-accounts` remained unauthenticated. |
| **`971eefb`** | `2026-12-13` | `app/api/admin/ad-accounts/assign/route.js`, `lib/adAccountModel.js` | Concurrent assignment writes + MongoDB driver v6 `findOneAndUpdate` normalization | Local DB only; does not touch Meta API. |

---

## 11. Logs and Activity Timeline

*(All sensitive identifiers, customer names, emails, UIDs, BM IDs, App IDs, and tokens are omitted/redacted. All timestamps below are UTC directly observed from MongoDB collections.)*

### 11.1 Observed Database Metrics (Read-Only Snapshot at `2026-12-14T04:27Z`)
- **`metaAdAccounts` (467 total):** `310` Active (`accountStatus: 1`), `152` Disabled (`accountStatus: 2`), `5` Unsettled/Inactive (`accountStatus: 3`).
- **`disableReason` breakdown among disabled accounts:** `1` (`127` accounts — *ADS_INTEGRITY_POLICY*), `3` (`15` accounts — *RISK_PAYMENT*), `2` (`3` accounts — *ADS_IP_REVIEW*), `22` (`3` accounts), `19` (`2` accounts).
- **`metaSyncState` (`bm_ad_accounts`):**
  - `lastFullReconcileAt`: `2026-12-14T03:57:10.616Z` (`lastAccountCount: 467`)
  - `lastUsagePct`: `0`, `lastAppUsage`: `null`, `lastAdAccountUsage`: `null`
  - `lastRateLimitAt`: `2026-12-14T04:07:03.926Z`
  - `backoffUntil`: `2026-12-14T04:08:03.926Z`
- **`adAdvertisingCache`:** `5,883` cached entries; `overview:daily-ledger:v1` fetched at `2026-12-14T03:52:38.923Z`.
- **`webhookEvents`:** `0` documents.
- **`balanceLogs` (`ad_account_topup`):** `890` top-ups in the past 14 days; `22` had floating-point precision artifacts; `4` pairs had identical `previousBudget` on sequential top-ups; busiest observed minute had `5` top-ups.

### 11.2 Chronological Activity & Incident Timeline

| Timestamp (UTC) | Source | Event / Observation |
|---|---|---|
| `2026-12-06T15:42:06Z` – `15:45:17Z` | `balanceLogs` | `act_1186557530328060` receives 3 rapid `$1–$1.13` top-ups (`$396.87 → $400.00`). |
| `2026-12-06T15:45:56Z` | Git (`b99a17c`) | `dollarsToMetaSpendCapCents` (`* 100`) committed. |
| `2026-12-06T15:58:41Z` – `16:04:10Z` | `balanceLogs` | `act_1186557530328060` receives 3 `$1` top-ups starting from `previousBudget: 40000` (100× inflation observed in Meta sync), sending `4,000,100`–`4,000,300` to Meta. |
| `2026-12-07T03:44:04Z` & `03:44:17Z` | `balanceLogs` | `act_3772938439627529` topped up `$500` twice **13s apart** by `key_manager` with identical `previousBudget: 11452.6` (race/double-submit). |
| `2026-12-09T17:59:01Z` – `18:06:14Z` | `balanceLogs` | `act_1186557530328060` receives 6 rapid `$1–$2` top-ups in 7 minutes; `previousBudget` jumps from `40,004` → `4,000,400` → `400,040,600` ($400M). |
| `2026-12-09T18:28:53Z` | Git (`d573a81`) | Reverted `* 100` conversion back to `dollarsToMetaAccountSpendCap`. |
| `2026-12-09T18:30:51Z` – `18:40:22Z` | `balanceLogs` | `act_1186557530328060` topped up `$15` and `$200` on `$400,040,600` base (`→ $400,040,815`). |
| `2026-12-09T18:46:56Z` | `adAdvertisingSyncLogs` | Customer campaign status toggle logged on `act_1186557530328060` (`4039ms`). |
| `2026-12-12T06:07Z` – `14:54Z` | `balanceLogs` | Three `$1–$2` top-ups on `act_1186557530328060` (`→ $400,040,819`). |
| `2026-12-13T21:42Z` – `2026-12-14T03:52Z` | `syncLogs` | Continuous `[Auto-fetch] Reconciled 467 accounts` runs (4–129 accounts updated per pass, firing ledger refreshes). |
| `2026-12-14T03:52:38Z` | `adAdvertisingCache` | `overview:daily-ledger:v1` refreshed across BM accounts. |
| `2026-12-14T03:57:10Z` | `metaSyncState` | Last successful full reconcile (`467` accounts). |
| `2026-12-14T04:07:03Z` – `04:07:04Z` | `syncLogs` / `metaSyncState` | **Meta API Rate Limit Hit:** `[Auto-fetch] Reconcile failed: Meta API error: Application request limit reached`. `backoffUntil` set for only 60 seconds (`04:08:03Z`). |
| `2026-12-14T04:11:54Z` – `04:19:36Z` | `syncLogs` | Four consecutive `[Auto-fetch] Reconcile failed: Meta API error: An unexpected error has occurred. Please retry your request later.` (`04:11:54`, `04:13:08`, `04:15:23`, `04:19:36`). |

---

## 12. Findings and Risk Classification

### FINDING-01 — Unthrottled Auto-Fetch Loop Chained to 930–1,400+ Request Ledger Warmup
- **Severity:** CRITICAL
- **Affected Module:** Core Meta Sync & Advertising Ledger
- **File Paths:** `lib/autoMetaFetch.js`, `lib/advertising/ledger.js`, `app/api/admin/ad-accounts/route.js`, `app/api/user/ad-accounts/route.js`, `app/api/events/route.js`, `app/api/admin/dashboard-summary/route.js`, `app/api/cron/meta-fetch/route.js`
- **Functions:** `startAutoMetaFetch()`, `runFullReconcile()`, `getReconcileDelay()`, `warmAdvertisingOverviewLedger()`, `buildFullLedger()`, `refreshRecentLedger()`, `fetchLedgerSlice()`
- **Technical Explanation:** `startAutoMetaFetch()` is executed at module top-level across 5 route files, immediately running a startup reconcile and scheduling an endless `2.5–5 min` loop regardless of `autoSyncEnabled` or `syncFrequency: "manual"`. Every successful reconcile triggers `warmAdminOverviewLedger()`, which fans out up to `3` Graph Batch sub-requests per ad account across 310–467 accounts (~930–1,400+ Graph operations). In multi-process deployments or when local dev servers share the DB, multiple loops run independently because `globalThis` and `inFlightBuild` are per-process and `runFullReconcile()` lacks a cross-process minimum-interval DB check.
- **Supporting Evidence:** `syncLogs` (`2026-12-14T04:07:04.194Z` `Application request limit reached`), `adAdvertisingCache` (`5,883` entries), `docs/advertising-phase4-perf.md` (measured 1,656 Graph calls on cold overview).
- **Potential Impact:** Sustained high-frequency machine-generated API bursts trigger Meta app-level throttling (Code 4), degrade app trust scores, and contribute to automated-activity flags.
- **Recommended Solution:** Remove `startAutoMetaFetch()` from API route module imports; decouple `warmAdminOverviewLedger()` from the 5-minute account reconciler; honor `autoSyncEnabled` / `syncFrequency`; enforce a DB-backed minimum interval (`lastFullReconcileAt`) before running `runFullReconcile()`.
- **Further Investigation Required:** Check production process manager (PM2 / Hostinger / Docker) to confirm how many Node worker processes are running concurrently.

### FINDING-02 — Rate-Limit Blindness (`x-business-use-case-usage`, Code 4/17) & Active Retries During Throttling
- **Severity:** CRITICAL
- **Affected Module:** Rate Limiting & Meta HTTP Clients
- **File Paths:** `lib/metaSyncState.js`, `lib/syncMath.js`, `lib/advertising/errors.js`, `lib/advertising/metaClient.js`, `lib/metaApiService.js`
- **Functions:** `recordRateUsage()`, `isRateLimitError()`, `noteUsage()`, `classifyMetaError()`, `graphRequest()`, `runBatchChunk()`, `fetchAdAccountInsights()`, `updateSpendCap()`
- **Technical Explanation:** (1) Neither subsystem parses `x-business-use-case-usage`, causing `lastUsagePct` to stay `0` before hitting limits. (2) `classifyMetaError()` does not recognize Meta Error Code `4` or Code `17` as `rate_limit`. (3) `graphRequest()` and `runBatchChunk()` explicitly retry `rate_limit` errors up to 2 more times after 1.5s–3s. (4) `fetchAdAccountInsights()` sleeps 60s per account on Code 613 inside a loop without aborting or recording global backoff. (5) `lib/advertising/errors.js` uses an isolated module-local `Map` instead of MongoDB `metaSyncState`, and `updateSpendCap()` ignores backoff completely.
- **Supporting Evidence:** `metaSyncState` doc showed `lastUsagePct: 0, lastAppUsage: null, lastAdAccountUsage: null` right at `lastRateLimitAt: 2026-12-14T04:07:03.926Z`; `lib/advertising/metaClient.js:91,198`.
- **Potential Impact:** Repeated requests hammered into an already-throttled Meta App/Ad Account escalate temporary rate limits into automated-abuse enforcement.
- **Recommended Solution:** Unify rate-limit state in MongoDB (`metaSyncState`), parse `x-business-use-case-usage` + `x-app-usage` + `x-ad-account-usage`, classify Codes `4, 17, 32, 613, 80000–80006` as `rate_limit`, and **immediately abort without retrying** on any rate-limit response.
- **Further Investigation Required:** Inspect Meta App Dashboard → Rate Limit / Insights charts for the past 14–30 days.

### FINDING-03 — Historical 100× Spend-Cap Bug & Unvalidated Float / Race-Condition Top-Ups
- **Severity:** CRITICAL
- **Affected Module:** Top-Up & Spend Cap Management
- **File Paths:** `app/api/admin/ad-accounts/top-up/route.js`, `app/api/user/ad-accounts/top-up/route.js`, `app/api/admin/ad-accounts/route.js`, `lib/metaApiService.js`, `lib/accountMath.js`
- **Functions:** `POST` (both top-up routes), `PATCH` (`admin/ad-accounts`), `updateSpendCap()`, `dollarsToMetaAccountSpendCap()`
- **Technical Explanation:** Commit `b99a17c` (`2026-12-06`) introduced `* 100` on `POST /act_{id}` `spend_cap`, inflating spend caps by 100× per top-up until `d573a81` (`2026-12-10`). Currently, both top-up routes still: (a) calculate `newBudgetDollars` from stale `metaAdAccounts` cache instead of live Meta state under a per-account distributed lock, (b) lack idempotency keys (allowing duplicate Meta writes on double-clicks/retries), (c) pass unrounded IEEE-754 floats (`92.75999999999999`) to Meta, and (d) in the user top-up route, perform non-atomic `$set` wallet deduction and skip verifying `account.uid === auth.uid`.
- **Supporting Evidence:** `balanceLogs` for `act_1186557530328060` (`$400 → $400,040,819`), `act_3772938439627529` (two `$500` top-ups 13s apart with identical `previousBudget: 11452.6`), 22 float-artifact entries in 14 days.
- **Potential Impact:** Sudden extreme spend-cap jumps (to hundreds of millions of dollars), duplicate Meta `POST /act_{id}` writes, wallet desync, and unauthorized cross-user spend-cap modifications.
- **Recommended Solution:** Acquire a per-`metaAccountId` MongoDB lock + require idempotency key, read fresh `spend_cap` from Meta before computing `newBudget`, round to 2 decimals (`Math.round(x * 100) / 100`), use atomic `$inc` with `$gte` balance guard, and enforce `account.uid === auth.uid`.
- **Further Investigation Required:** Audit all accounts in `metaAdAccounts` touched between `2026-12-06` and `2026-12-10` in Meta BM and reset any abnormally inflated `spend_cap` values manually in Business Manager.

### FINDING-04 — Unauthenticated Admin & User Meta Endpoints (Allowing Unauthenticated Meta Writes)
- **Severity:** CRITICAL
- **Affected Module:** API Authentication & Authorization
- **File Paths:** `app/api/admin/ad-accounts/route.js`, `app/api/admin/meta-api/route.js`, `app/api/admin/meta-api/sync/route.js`, `app/api/user/ad-accounts/route.js`, `app/api/user/ad-accounts/refresh/route.js`, `app/api/user/ad-accounts/rename/route.js`, `app/api/user/ad-accounts/history/route.js`, `app/api/cron/meta-fetch/route.js`, `app/api/cron/sync/route.js`
- **Functions:** `GET`/`POST`/`PATCH`/`DELETE` handlers in the above route files
- **Technical Explanation:** `PATCH /api/admin/ad-accounts` calls `updateSpendCap()` on Meta with zero auth check. `/api/admin/meta-api` and `/api/admin/meta-api/sync` allow unauthenticated reads/writes of Meta credentials and forced sync triggers. `/api/cron/*` routes bypass auth whenever `CRON_SECRET` is unset (and `.env` has no `CRON_SECRET`). `/api/user/ad-accounts/refresh` trusts body `uid` without Firebase verification.
- **Supporting Evidence:** Direct inspection of every line in the listed route handlers and `.env` variable names.
- **Potential Impact:** Any external caller, scanner, or unauthorized user can trigger Meta API writes (`spend_cap`) or sync floods without credentials.
- **Recommended Solution:** Enforce `requireAdmin()` / `requireCustomer()` on all admin/user routes and fail closed (`503`/`401`) in cron and webhook routes when secrets are unconfigured.
- **Further Investigation Required:** Review HTTP access logs (Nginx/Hostinger/Vercel) for unexpected external hits to `/api/admin/ad-accounts`, `/api/admin/meta-api/sync`, or `/api/cron/*`.

### FINDING-05 — Cross-Account Campaign Status IDOR & Unthrottled Campaign Mutation Endpoint
- **Severity:** HIGH
- **Affected Module:** Advertising Campaign Control
- **File Paths:** `app/api/advertising/campaigns/status/route.js`, `lib/advertising/metaClient.js`
- **Functions:** `POST` (`campaigns/status`), `updateCampaignStatus()`
- **Technical Explanation:** `assertCustomerAccount(auth.uid, accountId)` checks ownership of `accountId`, then `updateCampaignStatus(campaignId, status)` sends `POST /{campaignId}` directly without verifying that `campaignId` belongs to `accountId`. Additionally, no per-user/per-campaign rate limit exists on the endpoint.
- **Supporting Evidence:** `app/api/advertising/campaigns/status/route.js:18–27` and `lib/advertising/metaClient.js:741–750`.
- **Potential Impact:** A customer could toggle campaigns belonging to another customer's ad account or script rapid toggles.
- **Recommended Solution:** Fetch `GET /{campaignId}?fields=account_id` (or verify against `/{accountId}/campaigns`) before `POST /{campaignId}`, and add server-side rate limiting.
- **Further Investigation Required:** Check `adAdvertisingSyncLogs` or Meta Activity Log for any unexpected campaign status changes.

### FINDING-06 — Double Meta Fan-Out on Overview `refresh=1` and Unauthenticated Video Proxy
- **Severity:** HIGH
- **Affected Module:** Advertising Overview & Creative Video Proxy
- **File Paths:** `app/api/admin/advertising/overview/route.js`, `app/api/advertising/video-proxy/route.js`, `app/api/admin/advertising/video-proxy/route.js`
- **Functions:** `GET` (`admin/advertising/overview`), `GET` (`video-proxy`)
- **Technical Explanation:** On `refresh=1`, `admin/advertising/overview` runs `fetchRangeDirectBatch()` across all 467 accounts synchronously and then triggers `warmAdminOverviewLedger()` in `after()`, doubling the Meta batch burst. Both `video-proxy` routes lack Firebase auth and retry Meta CDN URLs with `access_token` query parameters.
- **Supporting Evidence:** `app/api/admin/advertising/overview/route.js:34–47`; `app/api/advertising/video-proxy/route.js:7–68`.
- **Potential Impact:** Heavy API bursts on manual refresh; unauthenticated video proxy traffic using the app's Meta token.
- **Recommended Solution:** Remove redundant `after()` warmup when `refresh=1` already fetched fresh data (or update the ledger directly from one pass), and gate `video-proxy` behind `requireCustomer`/`requireStaff`.
- **Further Investigation Required:** None.

### FINDING-07 — Dead / Unwired Rate-Limiting Settings & Shared Local/Prod Environments
- **Severity:** MEDIUM
- **Affected Module:** Advertising Settings & Deployment Configuration
- **File Paths:** `lib/advertising/service.js`, `app/(admin)/admin/advertising/settings/page.jsx`, `.env`
- **Functions:** `getAdvertisingConfig()`, `updateAdvertisingConfig()`
- **Technical Explanation:** Settings stored in `adAdvertisingSettings` (`maxRequestsPerMinute: 60`, `syncFrequency: "manual"`, `refreshOnMount`, `cacheTtlMinutes`) are never read by `metaClient.js`, `cache.js`, or `autoMetaFetch.js`. Meanwhile, local `.env` points to the live `ad_buzz` MongoDB, meaning running local dev/scripts runs concurrent `autoMetaFetch` loops using the production Meta token.
- **Supporting Evidence:** Code search across `lib/` and `app/`; `balanceLogs` on Dec 6–9 showing `b99a17c` active on `admin` calls while production ran without it.
- **Potential Impact:** Admins believe rate limits and `"manual"` sync are active when they are not; local testing competes with production for Meta API quota.
- **Recommended Solution:** Wire `adAdvertisingSettings` into `metaClient.js` / `autoMetaFetch.js` or remove misleading controls; isolate local `.env` to a separate staging DB and sandbox Meta token.
- **Further Investigation Required:** Confirm how production vs local servers are deployed and whether `.env` is shared across multiple hosts.

### FINDING-08 — Unsecured Webhook Fallback When Secrets Are Missing
- **Severity:** MEDIUM
- **Affected Module:** Meta Webhook Receiver
- **File Paths:** `app/api/meta/webhook/route.js`, `lib/webhookAuth.js`
- **Functions:** `verifyWebhookSignature()`, `isValidVerifyChallenge()`, `handleWebhookPayload()`
- **Technical Explanation:** Both `verifyWebhookSignature()` and `isValidVerifyChallenge()` return `true` when `appSecret` / `verifyToken` is empty. If `appSecret` is missing, any forged POST to `/api/meta/webhook` triggers `requestPrioritySync()` or `runFullReconcile("webhook-fallback")`.
- **Supporting Evidence:** `lib/webhookAuth.js:6–27`; `webhookCount: 0` in MongoDB.
- **Potential Impact:** Unauthenticated external POSTs could trigger Meta sync bursts if webhook secrets are not configured.
- **Recommended Solution:** Fail closed (`return false`) when `appSecret` or `verifyToken` is unconfigured.
- **Further Investigation Required:** Verify whether `appSecret` is configured in `metaSettings` in production.

### FINDING-09 — Permission Fallback Causes 2× Requests on Non-MANAGE Accounts
- **Severity:** LOW
- **Affected Module:** Prepaid Balance Sync
- **File Paths:** `lib/metaApiService.js`, `lib/advertising/metaClient.js`
- **Functions:** `fetchPaginated()`, `fetchSingleAdAccountFromMeta()`, `fetchAccountsWithFallback()`
- **Technical Explanation:** Every sync first requests `funding_source_details,is_prepay_account` and falls back to base fields on permission errors, doubling Graph requests for accounts lacking `MANAGE` task permission.
- **Supporting Evidence:** `lib/metaApiService.js:187–192, 242–245`; `lib/advertising/metaClient.js:367–376`.
- **Potential Impact:** Extra unnecessary Graph API calls on every scheduled pass.
- **Recommended Solution:** Cache per-account or per-token prepaid field capability in `metaSyncState` / `metaAdAccounts` for e.g. 24h instead of retrying failed fields every 5 minutes.
- **Further Investigation Required:** None.

### FINDING-10 — Normal Legitimate Operations Ruled Out as Violation Causes
- **Severity:** INFORMATIONAL
- **Affected Module:** UI Tables, Campaign Toggles, Standard Reads
- **File Paths:** `app/Component/Advertising/CampaignTable.jsx`, `lib/advertising/metaClient.js`, `lib/whatsappService.js`
- **Technical Explanation:** Campaign status toggles require explicit human confirmation (`Swal.fire`) and never auto-toggle. WhatsApp messages (`lib/whatsappService.js`) only fire on explicit admin deposit approvals/rejections or test messages. No headless browser automation, credential stuffing, or automated ad-creation scripts exist in the repository.
- **Supporting Evidence:** Complete code inspection of `app/`, `lib/`, and `scripts/`.

---

## 13. Confirmed Root Cause vs. Unknown Factors

### 13.1 What Source Code & DB Evidence Definitely Prove
1. **Confirmed Excessive Machine-Generated API Activity & Rate-Limit Exhaustion:** `startAutoMetaFetch()` + `warmAdminOverviewLedger()` automatically generate ~930–1,400+ Meta Graph API calls every few minutes without any user action, directly causing `Application request limit reached` (Code 4) in production logs (`2026-12-14T04:07:04.194Z`), compounded by missing `x-business-use-case-usage` tracking, split backoff state, and rate-limit retries.
2. **Confirmed Extreme Spend-Cap Anomaly (`b99a17c`):** The 100× spend-cap bug (`2026-12-06` to `2026-12-09`) caused real Meta ad account `spend_cap` values (confirmed on `act_1186557530328060`) to jump from `$400` to `$400,040,819` across rapid `$1–$2` top-ups, and that account is currently `accountStatus: 2` with `disableReason: 1`.
3. **Confirmed Missing Auth on Admin Write/Sync Endpoints:** Unauthenticated `/api/admin/ad-accounts` (`PATCH` → `updateSpendCap`) and `/api/admin/meta-api/sync` expose Meta write/sync capabilities without authentication.

### 13.2 What Cannot Be Established From Code Alone (Unknown / Meta-Internal Factors)
1. **Which Specific Ad Account(s) Triggered the User's Exact Restriction Notice:** `metaAdAccounts` shows `152` accounts with `accountStatus: 2` (`127` with `disableReason: 1`). The exact `act_<id>` shown in the user's Business Support Home screenshot is not specified in the prompt.
2. **Meta's Internal Account Integrity Signals:** Meta's restriction message (*"automations where a large amount of activity is quickly created by a machine; automations that mimic human activity"*) may be triggered by:
   - App-level / Business-Manager-level API behavior (e.g., Code 4 exhaustion, rapid `spend_cap` spikes to `$400M`, or automated batch polling across 467 accounts), **OR**
   - External signals invisible to AdBuzz: browser automation/extensions used by staff or customers inside Ads Manager, IP/proxy/VPN anomalies, shared payment instruments/cards, newly created/unwarmed BM profiles, or third-party integrations sharing the same ad account or Business Manager.
3. **Production Runtime Topology & HTTP Access Logs:** Exact PM2 worker count, Nginx/Hostinger access logs, and whether any external caller hit the unauthenticated `/api/admin/*` or `/api/cron/*` routes cannot be verified from the workspace alone.

---

## 14. Recommended Remediation Plan

### Immediate Actions (Do Today — Operational & Emergency Containment)
1. **Disable/Pause Background Auto-Polling & Ledger Warmup:** Stop `warmAdminOverviewLedger()` from running inside `runFullReconcile()`, and honor `metaSettings.autoSyncEnabled` + `adAdvertisingSettings.syncFrequency` (`"manual"`).
2. **Lock Down Unauthenticated Routes:** Add `requireAdmin` to `/api/admin/ad-accounts`, `/api/admin/meta-api`, `/api/admin/meta-api/sync`, and fail closed on `/api/cron/*` (`CRON_SECRET` mandatory) and `/api/meta/webhook` (`appSecret` mandatory).
3. **Isolate Local Dev from Production DB/Token:** Point local `.env` to a staging/dev database and never share the live Meta token across dev/prod processes.
4. **Manual Meta Business Manager Audit & Appeal:** In Meta Business Support Home, request review for the restricted account(s) (only after stopping the API flood), and manually correct any inflated `spend_cap` values (such as `act_1186557530328060`'s `$400,040,819`) inside Meta Business Manager.

### Short-Term Fixes (1–3 Days — Code Safety & Compliance)
1. **Fix Rate-Limit Handling Across Both Clients:** Parse `x-business-use-case-usage`, classify Codes `4, 17, 32, 613, 80000–80006`, remove retries on `rate_limit` in `lib/advertising/metaClient.js`, abort `syncAllAdAccounts()` on first rate-limit error, and unify backoff in MongoDB `metaSyncState`.
2. **Make Top-Ups Atomic, Idempotent, & Live-Verified:** Acquire per-`metaAccountId` lock, require idempotency key, fetch live `spend_cap` from Meta before adding `topUpAmount`, round to 2 decimals, use atomic `$inc` wallet deduction, and enforce `account.uid === auth.uid` on user top-ups.
3. **Fix Cross-Account Campaign Status IDOR & Video Proxy Auth:** Validate that `campaignId` belongs to `accountId` before `POST /{campaignId}`, and add auth checks to `video-proxy`.

### Long-Term Architectural Improvements
1. **Consolidate Into One Single Meta Graph Client:** Merge `lib/metaApiService.js` and `lib/advertising/metaClient.js` into a single rate-limited, token-bucketed Graph client using `Authorization: Bearer` headers instead of `?access_token=` query params.
2. **Dedicated Single-Instance Worker / Scheduled Cron:** Move all scheduled Meta syncs out of Next.js web route module top-levels into a single dedicated cron/worker with DB-enforced cooldowns (`>= 15–30 min` for full BM reconcile, on-demand for overview).
3. **Incremental Webhooks + Targeted Refresh:** Configure `META_APP_SECRET` and `META_WEBHOOK_VERIFY_TOKEN` in production so status updates trigger single-account refreshes rather than 467-account polling.

### Monitoring and Alerting Improvements
1. **Persistent Meta API Telemetry:** Log every Graph API call count, endpoint, status code, and `x-app-usage` / `x-business-use-case-usage` percentages (without tokens) into an indexed `metaApiUsageLogs` collection (with TTL).
2. **Real-Time Threshold Alerts:** Alert admins (and pause non-essential reads) automatically when usage exceeds `70%` or any `4 / 17 / 613 / 80004` error occurs.

---

## 15. Implementation Roadmap for Another Coding Agent

> **Execution Note:** Implement tasks in strict dependency order (`Task 1 → Task 7`). Run `npm test` and `npm run build` after each task. Do not modify historical `balanceLogs` or run migrations on production `adAccounts`.

### Task 1: Enforce Authentication & Authorization on All Unprotected Meta/Admin/User Routes
- **Objective:** Close all unauthenticated and IDOR paths that can trigger Meta API writes or sync floods.
- **Exact Affected Files:**
  - `app/api/admin/ad-accounts/route.js`
  - `app/api/admin/meta-api/route.js`
  - `app/api/admin/meta-api/sync/route.js`
  - `app/api/user/ad-accounts/route.js`, `refresh/route.js`, `rename/route.js`, `history/route.js`, `top-up/route.js`
  - `app/api/cron/meta-fetch/route.js`, `app/api/cron/sync/route.js`
  - `app/api/meta/webhook/route.js`, `lib/webhookAuth.js`
  - `app/api/advertising/video-proxy/route.js`, `app/api/admin/advertising/video-proxy/route.js`
  - `app/api/advertising/campaigns/status/route.js`
- **Required Changes:**
  - Add `requireAdmin(request, ...)` with appropriate `PERMISSIONS` (`VIEW_AD_ACCOUNTS`, `MANAGE_AD_ACCOUNTS`, `VIEW_META_API`, `MANAGE_META_API`) to all handlers in `admin/ad-accounts`, `admin/meta-api`, and `admin/meta-api/sync`.
  - Add `requireCustomer(request)` to all `api/user/ad-accounts/*` routes and derive `uid` strictly from `auth.uid` (verify `account.uid === auth.uid && account.unassignedAt == null` in `top-up`, `refresh`, `rename`, `history`).
  - Fail closed in `cron/meta-fetch`, `cron/sync` (reject `401`/`503` if `!CRON_SECRET`), and `lib/webhookAuth.js` (return `false` if `!appSecret` / `!verifyToken` in production).
  - Gate `video-proxy` routes with `requireCustomer` / `requireStaff`.
  - In `api/advertising/campaigns/status/route.js`, verify via Meta (`GET /{campaignId}?fields=account_id`) or campaign cache that `campaignId` belongs to `access.account.metaAccountId` before calling `updateCampaignStatus()`.
- **Dependencies:** None (must be done first).
- **Potential Regression Risks:** Frontend callers using raw `fetch()` instead of `authFetch()` (`app/(admin)/admin/ad-accounts/page.jsx`, `meta-api/page.jsx`, `user-dashboard/ad-account/page.jsx`) will receive `401` unless updated to `authFetch(..., user)`! **Audit and switch every frontend `fetch("/api/...")` caller for these routes to `authFetch()`.**
- **Testing Requirements:** Update/add unit & route tests verifying `401` without Bearer token, `403` on wrong role/unowned account, and `200` with `authFetch`.
- **Acceptance Criteria:** Zero unauthenticated callers can trigger any Meta read/write or modify account settings.

### Task 2: Decouple & Throttle `autoMetaFetch` and Stop Automatic Ledger Warmup Storms
- **Objective:** Eliminate unrequested ~1,000-call background Meta bursts and multi-process polling duplication.
- **Exact Affected Files:**
  - `lib/autoMetaFetch.js`
  - `app/api/admin/ad-accounts/route.js`, `app/api/user/ad-accounts/route.js`, `app/api/events/route.js`, `app/api/admin/dashboard-summary/route.js`, `app/api/cron/meta-fetch/route.js`
  - `app/api/admin/advertising/overview/route.js`, `app/api/advertising/overview/route.js`
- **Required Changes:**
  - Remove module top-level `startAutoMetaFetch()` calls from all 5 route files (or guard behind an explicit server-only opt-in env var `ENABLE_AUTO_META_SYNC=true` + `settings.autoSyncEnabled === true`).
  - Remove `void warmAdminOverviewLedger(...)` from `runFullReconcile()` (`lib/autoMetaFetch.js:272`). Advertising ledger refreshes should occur only on explicit user/admin overview requests (respecting `cacheTtlMinutes` and `syncFrequency`).
  - In `runFullReconcile()`, check `metaSyncState.lastFullReconcileAt` inside MongoDB **before** calling `fetchAdAccountsFromBM()` and enforce a minimum DB-wide cooldown (e.g., `>= 10–15 min` for scheduled/startup runs) so multiple processes cannot cascade back-to-back reconciles.
  - Increase `BASE_RECONCILE_MS` (e.g., `15 * 60 * 1000`) and do not halve it to `2.5 min` just because `amountSpent` ticked up.
  - In `app/api/admin/advertising/overview/route.js`, do not trigger `warmAdminOverviewLedger()` in `after()` when `input.refresh` already executed `fetchRangeDirectBatch()`.
- **Dependencies:** Task 1.
- **Potential Regression Risks:** Dashboard data freshness becomes 10–15 min unless manually refreshed or triggered by verified webhook.
- **Testing Requirements:** Unit test `runFullReconcile` cooldown enforcement across simulated concurrent callers; verify `startAutoMetaFetch` does not fire on route import when disabled.
- **Acceptance Criteria:** Idle server produces `0` Meta API calls when `autoSyncEnabled` is `false`, and bounded single-process calls when enabled.

### Task 3: Unify Rate-Limit Tracking, Usage Header Parsing (`BUC`), and Remove Rate-Limit Retries
- **Objective:** Make all Meta API calls respect Meta's `x-business-use-case-usage`, `x-app-usage`, `x-ad-account-usage`, and Error Codes `4, 17, 32, 613, 80000–80006` via a single shared DB backoff state.
- **Exact Affected Files:**
  - `lib/syncMath.js`
  - `lib/metaSyncState.js`
  - `lib/advertising/errors.js`
  - `lib/advertising/metaClient.js`
  - `lib/metaApiService.js`
- **Required Changes:**
  - Update `parseUsageHeader()` / `recordRateUsage()` / `noteUsage()` to parse `x-business-use-case-usage` (nested `{ [bmId]: [{ call_count, total_cputime, total_time, estimated_time_to_regain_access }] }`) in addition to `x-app-usage` and `x-ad-account-usage`.
  - Update `isRateLimitError()` (`lib/syncMath.js`) and `classifyMetaError()` (`lib/advertising/errors.js`) to include Error Codes `4, 17, 32, 613, 80000, 80001, 80002, 80003, 80004, 80005, 80006` and `/request limit|too many calls|throttl/i`.
  - In `lib/advertising/metaClient.js` (`graphRequest` L91 and `runBatchChunk` L198), **remove `err.type === "rate_limit"` from retry conditions**—never retry a rate-limited request after 1.5s/3s; immediately record backoff and throw.
  - Replace `lib/advertising/errors.js`'s in-memory `backoffState` with reads/writes to MongoDB `metaSyncState` (with a brief 2s in-process read cache), and honor `estimated_time_to_regain_access` when provided.
  - Update `updateSpendCap()` and `fetchAdAccountInsights()` in `lib/metaApiService.js` to check `getBackoffRemainingMs()`, call `recordRateUsage()`, and abort `syncAllAdAccounts()` immediately if any rate-limit error occurs (remove the 60s sleep inside the account loop).
- **Dependencies:** Task 2.
- **Potential Regression Risks:** During high load, pages will return `429` cooldown messages instead of partially retrying; ensure UI displays friendly retry-after messages.
- **Testing Requirements:** Add unit tests in `tests/metaSyncState.test.js` and `tests/advertisingLogic.test.js` for `x-business-use-case-usage` parsing, Code 4/17 classification, and zero-retry on `rate_limit`.
- **Acceptance Criteria:** Any Code 4/17/613/80004 or usage ≥75% immediately halts all Meta requests across both `metaApiService` and `advertising/metaClient` for the full backoff duration.

### Task 4: Harden Top-Up & Spend Cap Atomicity, Idempotency, Precision, and Locking
- **Objective:** Prevent duplicate Meta `spend_cap` writes, race conditions, stale-cache overwrites, and float artifacts.
- **Exact Affected Files:**
  - `lib/accountMath.js`
  - `lib/metaApiService.js` (`updateSpendCap`)
  - `app/api/admin/ad-accounts/top-up/route.js`
  - `app/api/user/ad-accounts/top-up/route.js`
  - `app/(admin)/admin/ad-accounts-topup/page.jsx`, `app/(admin)/admin/ad-accounts/page.jsx`, `app/user-dashboard/ad-account/page.jsx`
- **Required Changes:**
  - In `lib/accountMath.js`, update `dollarsToMetaAccountSpendCap(amount)` to round cleanly to 2 decimal places (`Math.round(Number.parseFloat(amount || 0) * 100) / 100`) and reject `NaN` / negative / zero values.
  - Acquire a per-account lock in `syncLocks` (`topup:${metaAccountId}`, TTL 30s) around the top-up flow, and support an `idempotencyKey` (generated per modal submit in UI, deduped in MongoDB with unique index).
  - Inside the lock, fetch the **live** `spend_cap` from Meta via `fetchSingleAdAccountFromMeta(account.metaAccountId)` (instead of trusting stale `metaAdAccounts`), add `topUpAmount` rounded to 2 decimals, and only then call `updateSpendCap()`.
  - In `user/ad-accounts/top-up`, perform atomic wallet reservation (`findOneAndUpdate({ uid, availableBalance: { $gte: topUpAmount } }, { $inc: { availableBalance: -topUpAmount } })`) before/with rollback if Meta fails, instead of non-atomic `$set`.
  - Send `access_token` in `Authorization: Bearer ${token}` header inside `metaApiService.js` / `metaClient.js` instead of URL query strings.
- **Dependencies:** Task 1, Task 3.
- **Potential Regression Risks:** If Meta `GET /act_{id}` is temporarily rate-limited, top-ups will fail cleanly instead of guessing from stale cache (desired safe behavior).
- **Testing Requirements:** Unit tests for rounding (`92.75999999999999 → 92.76`), concurrent lock rejection, idempotency replay, and atomic wallet rollback on simulated Meta error.
- **Acceptance Criteria:** Concurrent double-clicks produce exactly 1 Meta `POST /act_{id}` call and 1 DB log entry; zero float precision artifacts.

### Task 5: Wire `adAdvertisingSettings`, Cache Prepaid Capability, and Add Request Telemetry
- **Objective:** Make `maxRequestsPerMinute` / `cacheTtlMinutes` real, stop repeated `funding_source_details` fallback failures, and log Meta API call volume.
- **Exact Affected Files:**
  - `lib/advertising/cache.js`, `lib/advertising/metaClient.js`, `lib/advertising/service.js`, `lib/metaApiService.js`
- **Required Changes:**
  - Wire `getAdvertisingConfig()` (`cacheTtlMinutes`, `maxRequestsPerMinute`) into `getCachedOrFetch()` and a token-bucket/sliding-window limiter in `metaClient.js`.
  - Record per-account `prepaidFieldsUnsupported: true` (TTL 24h) when `isFieldPermissionError` triggers, so subsequent syncs skip `funding_source_details` instead of issuing 2 requests per account.
  - Add lightweight counters/logs (without tokens) per Meta API endpoint & response code for observability.
- **Dependencies:** Task 3.
- **Testing Requirements:** Unit test rate-limiter cap (`maxRequestsPerMinute`) and prepaid fallback skip.
- **Acceptance Criteria:** `adAdvertisingSettings` controls actual API behavior and fallback calls drop by ~50% on non-MANAGE accounts.

---

## 16. Regression Testing Checklist

| # | Area | Test Case | Expected Result |
|---|---|---|---|
| 1 | **Duplicate API Requests** | Double-click Top-Up Confirm or send two identical `POST /api/.../top-up` requests with same `idempotencyKey` | Only 1 `POST /act_{id}` call issued to Meta; second returns cached result or `409 Conflict`. |
| 2 | **Concurrent Operations** | Two managers simultaneously top up the same `metaAccountId` with different amounts (`+$50`, `+$100`) | Per-account lock serializes or rejects second with `429/409`; final `spend_cap` equals `liveCap + 50 + 100` (never stale overwrite). |
| 3 | **Retry Behavior** | Mock Meta returning Code `4`, `17`, `613`, `80004`, or HTTP `429` | `graphRequest`, `runBatchChunk`, and `fetchSingleAdAccountFromMeta` perform **0** immediate retries and immediately set DB `backoffUntil`. |
| 4 | **Rate-Limit Handling** | Mock `x-business-use-case-usage` header at `80%` and `95%` | `metaSyncState` updates `lastUsagePct` and sets `backoffUntil`; subsequent calls in both `metaApiService` and `advertising/metaClient` abort before calling Meta. |
| 5 | **Campaign Creation & Modification** | Customer calls `POST /api/advertising/campaigns/status` with own `accountId` + another customer's `campaignId` | Rejected with `403 Forbidden`; no Meta `POST` executed. |
| 6 | **Budget Updates** | Call `PATCH /api/admin/ad-accounts` without auth / as customer / as authorized admin | Unauthenticated → `401`; customer → `403`; admin → rounds `spendCap` to 2 decimals and updates Meta + DB. |
| 7 | **Spend Cap Units & Precision** | Top up `$55` onto `$37.76`, and `$100` onto `$200.10` | `updateSpendCap` sends `{ spend_cap: 92.76 }` and `{ spend_cap: 300.1 }` (major units, max 2 decimals, never `* 100` and never `.75999999999999`). |
| 8 | **Top-Up Transaction Consistency** | Simulate Meta `POST /act_{id}` failure (`500` or Code `200`) during user and admin top-up | Wallet balance, `adAccounts.spendCap`, `metaAdAccounts.spendCap`, and `balanceLogs` remain 100% unchanged; simulate DB failure after Meta success → alert/reconciliation logged. |
| 9 | **Multiple Meta Integrations** | Trigger `metaSyncState` backoff via `autoMetaFetch`, then call `getCampaignView()` / `getAdminOverview()` | Advertising module sees DB `backoffUntil` and returns cached/backoff error without hitting Meta. |
| 10 | **Cron & Worker Duplication** | Import API routes and simulate 2 processes calling `runFullReconcile()` + `POST /api/cron/meta-fetch` simultaneously | Without `CRON_SECRET` → `401`; with `CRON_SECRET` → second caller skips due to lock AND minimum-interval check (`lastFullReconcileAt`). |
| 11 | **Auth & Permission Handling** | Hit `/api/admin/ad-accounts`, `/api/admin/meta-api`, `/api/admin/meta-api/sync`, `/api/user/ad-accounts/*`, `/api/advertising/video-proxy` without token or with mismatched `uid` | All return `401`/`403`; `POST /api/meta/webhook` without valid `X-Hub-Signature-256` returns `401`. |

---

## 17. Final Assessment

1. **Is there any confirmed implementation issue that could explain the restriction?**  
   **Yes — two confirmed technical issues directly align with Meta's enforcement and telemetry:**
   - **(a) Aggressive unthrottled background Meta API automation** (`startAutoMetaFetch` + `warmAdminOverviewLedger` firing ~930–1,400+ Graph requests every few minutes, missing `x-business-use-case-usage` / Code `4`/`17` backoff, and retrying into rate limits), which **provably hit Meta's `Application request limit reached` (Code 4)** in `syncLogs` (`2026-12-14T04:07:04Z`).
   - **(b) The Dec 6–9 100× `spend_cap` inflation bug (`b99a17c`) + rapid un-locked top-ups**, which escalated `act_1186557530328060` from `$400` to `$400,040,819` across repeated `$1–$2` top-ups (now Disabled with `disableReason: 1`).  
   Additionally, unauthenticated admin write/sync routes expose Meta mutations to external triggers.

2. **Are there any potentially risky automation patterns?**  
   **Yes.** Module top-level `startAutoMetaFetch()` across 5 routes, 2.5-minute adaptive polling that ignores `autoSyncEnabled` and `syncFrequency: "manual"`, coupling every 5-minute reconcile to a full Advertising ledger rebuild/refresh, double fan-out on overview `refresh=1`, and local dev + production servers sharing one MongoDB/Meta token.

3. **Could our application be generating excessive or duplicate Meta API requests?**  
   **Yes — confirmed.** Beyond the ~930–1,400+ sub-requests per warmup cycle and 1,656-call cold overview fan-outs, `metaClient.js` retries already rate-limited requests/batches, `syncAllAdAccounts` loops with 60s sleeps on Code 613, `funding_source_details` fallback doubles requests on non-MANAGE accounts, and multiple Node processes/environments can run overlapping `autoMetaFetch` loops.

4. **Are there any issues with campaign creation or modification workflows?**  
   The app does **not** create campaigns, ad sets, or ads on Meta, and UI toggles require explicit human confirmation. However, `POST /api/advertising/campaigns/status` has a **HIGH** authorization flaw: it verifies ownership of `accountId` but never verifies that `campaignId` belongs to `accountId` before calling `POST /{campaignId}`, and lacks per-user rate throttling.

5. **Could our top-up or spend cap implementation contribute to unusual account activity?**  
   **Yes — confirmed.** The Dec 6–9 `b99a17c` bug caused 100× spend-cap spikes up to `$400M+`; current top-up endpoints still read stale `metaAdAccounts` cache without per-account locking or idempotency keys (causing duplicate/overlapping `POST /act_{id}` writes such as 13s-apart `$500` top-ups on `act_3772938439627529`), send unrounded IEEE-754 floats, and `PATCH /api/admin/ad-accounts` allows unauthenticated `spend_cap` writes.

6. **Which issues should be addressed first?**  
   1. Stop the unrequested `startAutoMetaFetch()` + `warmAdminOverviewLedger()` background request storm immediately.  
   2. Enforce `requireAdmin` / `requireCustomer` / `CRON_SECRET` / `appSecret` on all unprotected Meta write & sync routes.  
   3. Fix rate-limit detection (`x-business-use-case-usage`, Code `4`/`17`), remove `rate_limit` retries, and unify backoff in MongoDB.  
   4. Lock and make top-ups atomic/idempotent using live Meta `spend_cap` reads and 2-decimal rounding.

7. **Which issues require Meta support or account-level investigation?**  
   - Determining **which specific internal signal** caused Meta's Account Integrity enforcement on the restricted ad account(s) (e.g., API Code 4 burst vs. `$400M` spend-cap spike vs. non-API signals like Ads Manager browser extensions, IP/device changes, payment cards, or BM trust history).
   - Submitting an official **Request Review / Appeal** via Meta Business Support Home after halting excessive API traffic.
   - Manually resetting any historically inflated `spend_cap` values (such as `act_1186557530328060`) inside Meta Business Manager, and verifying Meta App Access Tier & `subscribed_apps` webhook configuration.

8. **What should another coding agent fix first?**  
   Start with **Task 1 (Auth hardening on `/api/admin/ad-accounts`, `/api/admin/meta-api/*`, `/api/user/ad-accounts/*`, `/api/cron/*`, `/api/advertising/campaigns/status`)** and **Task 2 (Decouple/throttle `startAutoMetaFetch` and stop `warmAdminOverviewLedger` background bursts)** immediately—together they eliminate unauthorized Meta writes and stop the background API flood before fixing rate-limit unification (Task 3) and top-up atomicity/idempotency (Task 4).
