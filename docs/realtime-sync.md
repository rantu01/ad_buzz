# Realtime Meta Sync — Architecture

## Problem

Renames (and other metadata changes) made in Meta Business Manager did not
appear on the dashboard. Root cause: the auto-fetch copied only
`spendCap`/`spent` into `adAccounts`; `name`/`status`/`currency` were frozen
at import time, and the UI polled the full list every 30s.

## Architecture

```
Meta Business Manager / Graph API v22.0
        │  (owned + client ad_accounts edges, fetched concurrently;
        │   additional calls only when pagination is needed)
        │  (1 call per targeted refresh: /act_<id>)
        ▼
Webhook receiver (/api/meta/webhook) ──► MongoDB-backed priority queue
Authenticated cron worker (/api/cron/meta-fetch) ──► durable sync jobs
Full reconciler (4 min DB cooldown) ──► incremental diff (fingerprint)
        │  rate limiter (x-app-usage, backoffUntil, locks, throttle)
        ▼
MongoDB (metaAdAccounts + adAccounts — latest synced Meta state)
        │  granular change events (scoped: admin:meta channel + owner targeting)
        ▼
SSE (/api/events — ONE multiplexed stream per uid per tab; union of channels)
        ▼
Next.js UI (row-level setQueryData patches, no full refetch)
```

One stream per tab is load-bearing, not cosmetic: browsers cap persistent
connections per origin (6 on HTTP/1.1). The previous per-channel pooling held
3 permanent SSE streams per admin tab; multiple tabs starved fetch(), including
the RSC fetches behind `<Link>` navigation, freezing the page with a dead
sidebar. `app/Component/Hooks/useSSE.js` multiplexes all providers onto a
single `EventSource` with a channel union; every consumer filters by event type
as before.

## Meta API endpoints used

- `GET /{bmId}/owned_ad_accounts?fields=id,name,account_status,currency,balance,spend_cap,amount_spent,disable_reason`
- `GET /{bmId}/client_ad_accounts` (same fields)
- `GET /act_{id}?fields=…` (targeted refresh only)
- `GET /act_{id}/insights` (existing spend sync, unchanged)
- `POST /act_{id}` `{spend_cap}` (existing top-up, unchanged)

## Webhook events used

`ad_account` object fields (current Meta docs): `effective_status`,
`subscriptions`, `creative_fatigue`, `ad_recommendations`,
`in_process_ad_objects`, `with_issues_ad_objects`, `product_set_issue`.
**Not supported by Meta (no webhook exists):** ad-account rename,
status/spend-cap metadata change, BM account add/remove. These are covered
by incremental reconciliation + fingerprint diff.

## Sync strategy

- Fingerprint (SHA-256) over name, accountStatus, currency, balance,
  spendCap, amountSpent, disableReason; bulk-write only changed docs.
- New accounts upserted non-destructively (`ensureAdAccountsForMeta`);
  removed accounts deleted from `metaAdAccounts` and emitted as deleted.
- Webhook/manual targeted refreshes enqueue one idempotent account job per
  Meta account. Duplicate enqueues coalesce; a request arriving while that
  account job is running requests one follow-up run.
- Full-BM and spend sync actions also persist jobs before returning. Dashboard
  requests read the last successful MongoDB snapshot and do not wait for Meta.
- Admin/customer advertising-overview refreshes and initial daily-ledger
  warming use the same durable worker; forced overview refreshes return the
  current cached snapshot instead of synchronously fanning out Graph requests.
- The authenticated cron endpoint processes at most one queued job per hit,
  guarded by a MongoDB worker lock so overlapping cron invocations cannot
  run different jobs concurrently. A busy invocation returns immediately.
  When no job is ready, it checks the full reconcile; a database-wide
  4-minute cooldown prevents repeated BM scans when cron runs every minute.
- Jobs use MongoDB leases, bounded exponential retry (at most five job
  attempts), and recovery of expired running leases. Meta rate-limit
  responses are deferred; permanent credential/permission errors are not
  retried indefinitely.
- `syncAllAdAccounts` (insights/spend path) unchanged except rate-usage
  recording; per-account 5-min cooldown kept.

## MongoDB

- `metaAdAccounts`: raw Meta state + `fingerprint` + `importedAt`.
- `adAccounts`: UI source of truth; `name`/`metaAccountName`/`currency`/
  `status`/`spendCap`/`spent` follow Meta on every detected change.
- `metaSyncState` (`_id: "bm_ad_accounts"`): last reconcile, usage %, backoff.
- `metaSyncJobs`: durable `pending`/`running`/`completed`/`failed` jobs,
  deduped by job type/account or overview scope, with retry time and worker
  lease. Completed and terminally failed jobs expire after 30 days through a
  MongoDB TTL index; pending/running jobs are not TTL-eligible.
- `webhookEvents` (`_id` = dedupe key, TTL 24h): idempotent processing.
- `syncLocks`: existing mutexes + `manual:*` throttle timestamps.

## SSE events

- `ad_account.updated` — `{event, adAccountId, changes, account, syncedAt}`
- `ad_account.created` — `{event, adAccountId, account, syncedAt}`
- `ad_account.deleted` — `{event, adAccountId, syncedAt}`
- Legacy `sync` / `meta` / `ad-account` / `meta-status` kept for back-compat.
- Delivery is scoped (`lib/metaEvents.js`): every account event goes to the
  `admin:meta` channel (staff dashboards) plus targeted `emitToUser(uid)` for
  the assigned owner. `/api/events` auto-subscribes staff uids only (role
  checked on `users` once per connection); customers are never passively
  subscribed to other customers' account payloads. Status-only `meta-status`
  events remain broadcast (no account data).

## Freshness semantics

- `adAccounts.lastSyncedAt` = last **successful** sync. The spend-sync error
  path records `syncStatus: "error"` + `syncError` + `lastAttemptedSyncAt`
  and never advances `lastSyncedAt`, so a failed refresh cannot masquerade
  as fresh data in the "Last Refreshed" column.
- Ad-account API responses use the newer of `metaAdAccounts.importedAt` and
  `adAccounts.lastSyncedAt`. A recent targeted account refresh therefore is
  not hidden by an older full-reconcile snapshot timestamp.
- `GET /api/admin/meta-api/sync?type=status` exposes the operational snapshot
  (last reconcile, usage %, `backoffUntil`, pending/running jobs, SSE counts).
  Check pending job `availableAt`/lease fields to confirm cron-worker progress.
- `META_FETCH_TIMEOUT_MS` (default 30000) bounds each Meta request. Structured
  sync logs report API response, pagination, parsing, database read/write,
  duplicate-detection and total elapsed times.

## Rate-limit protection

Single shared server-side sync (clients never call Meta); locks;
60s manual throttle (429); priority queue coalescing + batching;
required-fields-only + correct pagination; usage-header pre-emptive
backoff (≥75%); no blind retry on 429/613; per-account insights cooldown.

## Retry / failure handling

Failures keep last good MongoDB data, log structured timings/counters to
`syncLogs` and process logs, then retry transient errors via the durable
queue. Rate-limit errors set `backoffUntil` and defer the job.

## Cache invalidation

Row patches apply directly from SSE payloads (no TTL wait). Generic events
fall back to React Query invalidation. Query `staleTime` 30s / `gcTime`
5 min unchanged.

## Environment variables

| Var | Purpose |
|---|---|
| `MONGODB_URI` / `MONGODB_DB_NAME` | existing, unchanged |
| `CRON_SECRET` | existing cron guard, unchanged |
| `META_FETCH_TIMEOUT_MS` | per-request Meta timeout in milliseconds; default 30000 |
| `META_FETCH_RETRIES` | retries for transient network/timeout, 5xx and brief 429 responses; default 2, maximum 3 |
| `META_SYNC_MAX_PAGES` | pagination safety limit per BM edge; default 100, maximum 1000 |
| `META_WEBHOOK_VERIFY_TOKEN` | **new** — must match the verify token entered in Meta App Dashboard |
| `META_APP_SECRET` | **new** (optional if stored in settings) — Meta App Secret for `X-Hub-Signature-256` verification |

`metaSettings` may also hold `appSecret` (set via Meta API Settings page;
only `hasAppSecret` is ever returned to clients).

## Hostinger deployment requirements

- Run the production app with `npm run build` followed by `npm run start`.
- Keep the Node.js app process running; do not serve the `.next` output as
  static files.
- Add a Hostinger Cron Job that POSTs to the worker every minute. Replace
  placeholders with the production hostname and the exact `CRON_SECRET`
  configured in the Node app:

  ```sh
  curl --fail --silent --show-error --max-time 180 \
    -X POST \
    -H 'Authorization: Bearer <CRON_SECRET>' \
    'https://<your-domain>/api/cron/meta-fetch'
  ```

  Set its schedule to `* * * * *`. This is required: no page/API request
  starts a process-local scheduler or executes queued Meta work. Ensure the
  Hostinger request/runtime limit exceeds the expected sync duration. If a
  worker is terminated, MongoDB recovers the job after its five-minute lease
  expires and a later cron invocation retries it.
- The `/api/events` route must be proxied as an unbuffered, long-lived
  response. The route sends `Content-Type: text/event-stream`,
  `Cache-Control: no-store, no-transform`, `Connection: keep-alive`, and
  `X-Accel-Buffering: no`.
- The app now sends `Cache-Control: no-store` for API responses and
  authenticated HTML entry points. Static `/_next/static` assets remain
  cacheable.
- SSE client connections are shared per browser user/channel set, cleaned up
  on navigation, and reconnected with bounded exponential backoff plus jitter.
- `sseManager` keeps connections in process memory. Use one Node process for
  SSE, or replace it with a shared pub/sub transport before enabling multiple
  independent app processes.
- After deployment, verify `https://<host>/` and
  `https://<host>/api/events?uid=<test-uid>` return promptly. A TCP timeout
  before receiving HTTP headers indicates a Hostinger DNS, firewall, proxy, or
  stopped-process problem rather than an application/browser cache problem.

## Webhook setup (Meta App Dashboard → Webhooks → ad_account)

1. Callback URL: `https://<your-domain>/api/meta/webhook` (must be HTTPS).
2. Verify token: the same value as `META_WEBHOOK_VERIFY_TOKEN`.
3. Subscribe fields: `effective_status` (+ any issue fields you want).
4. Per ad account: `POST /act_<id>/subscribed_apps` with an admin/system-user
   token that has `ads_management` (connects delivery to your callback).
5. Test: `GET /api/meta/webhook?hub.mode=subscribe&hub.verify_token=…&hub.challenge=123`
   should return `123`.

## Manual refresh

- Admin ad-accounts “Sync Spend”: client 5-min guard + server 60s throttle;
  returns once the spend job is persisted.
- Meta settings “Fetch from Meta BM”: queues an incremental reconcile and
  immediately returns the cached account snapshot; 60s throttle.
- New `refresh-account` action (`{action:"refresh-account", metaAccountId}`):
  30s throttle, durable targeted single-account fetch.

## Testing

Automated (`npm test`, 27 tests, no DB needed): remaining-balance math
(`computeRemainingBalance` null-vs-zero), fingerprint/diff change detection
(rename/status/cap/spent, prepaid-null guard, sub-cent tolerance),
rate-limit helpers (usage parse, exponential backoff bounds, 613/80004
detection), prepaid parser (cents→dollars, type-20 display strings, VISA
guard), webhook HMAC + challenge verification. Results logged in
`api-status.md`.

Manual (needs staging BM + webhook subscription):

1. Rename an account in BM → row updates live, no reload.
2. Add an account in BM → appears at next reconcile (≤5 min) without reload.
3. Remove an account → row disappears at next reconcile.
4. Open two tabs → one backend sync updates both.
5. Rapid refresh clicks → 429 `throttled` with `waitSec`, single Meta call.
6. Revoke token temporarily → UI keeps last good data + error in sync logs.
7. DevTools → Network: no access token in any client payload.

## Known Meta limitations

- No webhook for rename/metadata/BM membership — detection latency for
  those is bounded by the reconcile interval (2.5–5 min typical), which is
  the fastest Meta's API allows without wasteful high-frequency polling.
- `balance`/`spend_cap` are cent-precision integers in the API (÷100 locally).
- Insights (`spend/impressions/…`) remain on the separate spend-sync path.
- `Remaining balance` in the website is intentionally `spend_cap -
  amount_spent`. Meta's top-level `balance` is a different billing concept
  (amount due), so it must not be used as the remaining spend-cap value.
  Meta can also lag Business Manager briefly; the website timestamp now
  reflects the latest successful Graph API response, not page-cache time.
- The API cannot guarantee a push when Meta has not yet published a newer
  value. Webhooks do not include spend-cap or amount-spent changes, so the
  bounded reconciliation interval is the practical freshness limit.
