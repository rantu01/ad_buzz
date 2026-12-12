"use client";

import { useEffect, useRef } from "react";
import { auth } from "@/lib/firebaseClient";

const GRANULAR_EVENTS = [
  "balance",
  "sync",
  "meta",
  "ad-account",
  "ad_account.created",
  "ad_account.updated",
  "ad_account.deleted",
  "meta-status",
  "ticket.created",
  "ticket.updated",
  "deposit.created",
  "deposit.updated",
  "notify",
  "notification:read",
  "notice:published",
  "notice:updated",
  // Server emitters use the dotted form for these; without registering them
  // the browser never receives the event even though it is emitted.
  "notice.updated",
  "request.updated",
  "internal:group",
  "chat:message",
  "chat:presence",
  "chat:signal",
  "chat:call",
  "chat:call-status",
  "chat:reaction",
  "chat:read",
  "internal:conversation",
  "internal:message",
  "internal:read",
  "internal:signal",
  "internal:call",
  "internal:call-status",
  "internal:reaction",
  "internal:typing",
  "internal:presence",
];

// Per-tab connection id published by /api/events. Call signaling includes it
// so a call can be claimed by exactly one device per recipient.
const clientIds = new Map();
export function getSseClientId(uid) {
  return uid ? clientIds.get(uid) || null : null;
}

// Fast first retry (network blips should not leave chat stale for 15 s),
// exponential backoff to a sane ceiling, small jitter to avoid thundering herd.
const SERVER_RETRY_MS = 1000;
const MAX_BACKOFF_MS = 15000;
const JITTER_RATIO = 0.2;

// One physical EventSource per uid per tab. Subscribers declare the channels
// they need; the connection carries the UNION of all active channel sets, so
// N providers share 1 long-lived stream instead of N.
//
// Why this matters: browsers cap persistent connections per origin (6 on
// HTTP/1.1). The old per-channel pooling held 3 permanent SSE streams per
// admin tab (admin:tickets, admin:deposits, default). Two tabs — or one tab
// plus a long-held Meta API request (Sync Spend / Fetch-from-BM can run for
// minutes) — exhaust the pool, and every subsequent fetch() queues forever,
// including the RSC fetches behind Next.js <Link> navigation. The symptom is
// a "completely stuck" page whose sidebar clicks appear dead. Multiplexing
// to a single stream frees those slots regardless of HTTP version.
const connections = new Map(); // uid -> connection

function unionChannels(listeners) {
  const union = new Set();
  for (const l of listeners) for (const c of l.channels) union.add(c);
  return union;
}

function createConnection(uid) {
  const conn = {
    uid,
    listeners: new Set(),
    eventSource: null,
    closed: false,
    reconnectTimer: null,
    retryMs: SERVER_RETRY_MS,
    everOpened: false,

    connect() {
      if (conn.closed) return;
      conn.disconnectSource();
      const start = async () => {
        try {
          const user = auth.currentUser;
          if (!user) throw new Error("Not authenticated");
          const token = await user.getIdToken();
          const ticketRes = await fetch("/api/events/token", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
          });
          const ticketData = await ticketRes.json();
          if (!ticketRes.ok || !ticketData.ticket) throw new Error("SSE ticket failed");
          const params = new URLSearchParams({ ticket: ticketData.ticket });
          for (const channel of unionChannels(conn.listeners)) params.append("channel", channel);
          const es = new EventSource(`/api/events?${params.toString()}`);
          conn.eventSource = es;
          es.onopen = () => {
            conn.retryMs = SERVER_RETRY_MS;
            if (conn.everOpened) {
              for (const listener of [...conn.listeners]) {
                try { listener.onReconnect?.(); } catch {}
              }
            }
            conn.everOpened = true;
          };
          es.onmessage = (event) => conn.notify("message", event);
          for (const type of GRANULAR_EVENTS) {
            es.addEventListener(type, (event) => conn.notify(type, event));
          }
          es.onerror = () => {
            if (conn.closed) return;
            conn.disconnectSource();
            const jitter = Math.floor(Math.random() * Math.max(200, conn.retryMs * JITTER_RATIO));
            const delay = Math.min(conn.retryMs + jitter, MAX_BACKOFF_MS);
            conn.retryMs = Math.min(conn.retryMs * 2, MAX_BACKOFF_MS);
            conn.reconnectTimer = setTimeout(() => conn.connect(), delay);
          };
        } catch {
          if (conn.closed) return;
          const jitter = Math.floor(Math.random() * Math.max(200, conn.retryMs * JITTER_RATIO));
          const delay = Math.min(conn.retryMs + jitter, MAX_BACKOFF_MS);
          conn.retryMs = Math.min(conn.retryMs * 2, MAX_BACKOFF_MS);
          conn.reconnectTimer = setTimeout(() => conn.connect(), delay);
        }
      };
      start();
    },

    notify(type, event) {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        // Ignore malformed individual events without taking down the stream.
        return;
      }
      if (data?.connected && data?.clientId) {
        conn.clientId = data.clientId;
        if (conn.uid) clientIds.set(conn.uid, data.clientId);
      }
      if (type !== "message") conn.retryMs = SERVER_RETRY_MS;
      // One bad listener must never break delivery to the others.
      for (const listener of [...conn.listeners]) {
        try {
          listener.fn(type, data);
        } catch {
          // ignore
        }
      }
    },

    disconnectSource() {
      try {
        conn.eventSource?.close();
      } catch {
        // ignore
      }
      conn.eventSource = null;
    },

    subscribe(channels, fn, onReconnect) {
      const listener = { channels: new Set(channels), fn, onReconnect };
      const before = unionChannels(conn.listeners);
      conn.listeners.add(listener);
      if (conn.listeners.size === 1) {
        conn.connect();
      } else {
        // A newly requested channel needs a server-side subscription, which
        // is fixed at connect time — reconnect once to grow the union. This
        // happens at most when providers mount (page navigations reuse the
        // stable union); every consumer reconciles from the server on mount,
        // so the sub-second reconnect window cannot leave stale state.
        const after = unionChannels(conn.listeners);
        for (const c of after) {
          if (!before.has(c)) {
            conn.connect();
            break;
          }
        }
      }
      return () => {
        conn.listeners.delete(listener);
        if (conn.listeners.size === 0) conn.close();
        // The union intentionally never shrinks while listeners remain:
        // reconnecting to unsubscribe could drop events in flight. The extra
        // channel traffic is tiny and every listener filters by event type.
      };
    },

    close() {
      if (conn.closed) return;
      conn.closed = true;
      if (conn.reconnectTimer) clearTimeout(conn.reconnectTimer);
      conn.disconnectSource();
      if (connections.get(uid) === conn) connections.delete(uid);
      if (conn.clientId && clientIds.get(uid) === conn.clientId) clientIds.delete(uid);
    },
  };
  return conn;
}

export default function useSSE({ uid, channels = [], onEvent, onReconnect } = {}) {
  const onEventRef = useRef(onEvent);
  const onReconnectRef = useRef(onReconnect);
  useEffect(() => {
    onEventRef.current = onEvent;
    onReconnectRef.current = onReconnect;
  });

  const channelsKey = [...new Set(channels)].sort().join(",");

  useEffect(() => {
    if (!uid) return;

    const channelList = channelsKey ? channelsKey.split(",") : [];
    let connection = connections.get(uid);
    if (!connection || connection.closed) {
      connection = createConnection(uid);
      connections.set(uid, connection);
    }

    return connection.subscribe(
      channelList,
      (type, data) => onEventRef.current?.(type, data),
      () => onReconnectRef.current?.()
    );
  }, [uid, channelsKey]);

  return null;
}
