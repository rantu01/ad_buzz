# Real-Time Notification Implementation

## Existing architecture

The project previously used a MongoDB notification collection plus SSE streams.
The `/api/notifications` endpoints already enforced Firebase authentication and
served persistent per-user unread counts and history. Notification providers
in both dashboards listened for `notify` events and reconciled through the API.

The initial SSE route accepted a client-provided `uid` and therefore did not
authenticate stream identity. Notification writes also lacked idempotency keys,
and read updates were not emitted to other tabs.

## Problems addressed

- SSE connections now require a short-lived server-issued ticket.
- Stream identity is derived from the authenticated Firebase user, not a query
  parameter.
- Notification writes support optional `dedupeKey` values for replay-safe writes.
- Read/all/ref/type operations emit a `notification:read` event to the user's
  live tabs.
- Ad-account assignment, unassignment, top-ups, and internal chat messages now
  generate notification records where they were missing.
- Notification categories include ad accounts and internal chat.
- Staff channel access remains fail-closed if the server cannot verify identity.

## Real-time technology

The project uses Server-Sent Events through `/api/events`. It was retained
instead of adding Redis or Socket.IO because Next.js route handlers already
share an in-process SSE registry and the deployed architecture did not require
new infrastructure.

One physical SSE connection is multiplexed across providers per browser tab.
The browser obtains an authenticated 60-second SSE ticket from
`/api/events/token`; the ticket can be consumed once to open `/api/events`.
Automatic reconnect obtains a fresh ticket. The stream sends heartbeats and
the existing 15-second to 15-minute reconnection strategy remains in place.

## Backend implementation

- MongoDB collection: `notifications`
- Recipient API: `GET /api/notifications`
- Read API: `POST /api/notifications/read`
- SSE token: `POST /api/events/token`
- SSE stream: `GET /api/events`
- Live event: `notify`
- Cross-tab read event: `notification:read`

Notification creation is per recipient, preserving independent read state.
`dedupeKey` records are uniquely indexed for replay protection. Existing
notification documents remain compatible.

## Frontend implementation

The shared notification bell and history are used by admin and customer
dashboards. Both notification providers now:

- load authoritative MongoDB state on mount;
- reconcile on SSE reconnect;
- refresh on live notification events;
- receive live read-state updates;
- keep a 60-second background reconciliation fallback.

## Notification events covered

Existing and newly connected event sources include:

- Deposit submitted, approved, and rejected
- Support ticket created, replied, and status changed
- Ad-account request created and status changed
- Ad-account assigned and unassigned
- Ad-account top-ups by customer or admin
- Customer/admin live chat messages
- Internal staff chat messages
- Individual and global notice publication/update
- Notification read and mark-all-read actions

## Database changes

The implementation adds a partial unique notification index:

- collection: `notifications`
- key: `{ uid: 1, dedupeKey: 1 }`
- partial filter: `{ dedupeKey: { $type: "string" } }`

It does not delete or rewrite existing notification, deposit, ticket, account,
or balance records. An older sparse variant of the dedupe index is replaced
at startup without touching business data.

## Security

- Notification APIs derive identity from verified Firebase tokens.
- SSE tickets are server-issued and one-time.
- SSE stream recipients are resolved from the authenticated ticket.
- Staff-only channels are granted only after server-side staff-role lookup.
- Database lookup failure fails closed for staff channels.
- Notification reads are restricted to the authenticated UID.
- Customer/top-up and ad-account assignment writes use server identity/role
  checks where updated.

## Performance

- Existing Mongo indexes serve recipient history and unread counts.
- One shared SSE connection per UID/tab replaces duplicate provider streams.
- New notifications perform one small recipient event instead of full polling.
- Polling remains only as a reconciliation fallback.
- Reconnects reconcile missed state with one notification fetch.

## Verification

Successfully verified:

- Existing 106-test suite passes.
- Production Next.js build succeeds.
- Notification category and Mongo filter tests pass.
- SSE token route and read-state event compile in the production route graph.

## Production verification still required

- Exercise an actual Firebase login in the deployed environment.
- Verify SSE ticket exchange through the production proxy/load balancer.
- Verify customers do not receive staff channels.
- Verify multiple tabs receive read synchronization.
- Verify notification delivery after server restart and network interruption.
- Confirm multi-instance deployments are not expected until shared SSE
  infrastructure is introduced.

## Remaining limitations

- SSE delivery is process-local. A production deployment with more than one
  backend instance will deliver events only to connections attached to the
  generating instance. Persisted notifications remain safe and reconnect
  reconciliation restores missed rows, but instant cross-instance delivery
  requires a shared event bus.
- Browser polling and reconnect reconciliation remain fallbacks for reliability.
