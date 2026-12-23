"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import useSSE from "@/app/Component/Hooks/useSSE";
import { useNotificationSound } from "@/app/Component/Notifications/useNotificationSound";
import { useAdmin } from "./AdminProvider";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { authFetch } from "@/lib/authFetch";
import { adminFetch } from "@/lib/adminFetch";
import { hasSectionPermission } from "@/lib/permissions";

// Persistent notification-log provider for staff/admin. Single source of
// truth is the authenticated GET /api/notifications (MongoDB); the client never derives
// counts itself. Sound plays only for live SSE arrivals of unseen, unread
// notifications — polling/focus refreshes stay silent.
const NotificationContext = createContext({
  unread: 0,
  requestUnread: 0,
  items: [],
  total: 0,
  lastEventSeq: 0,
  refresh: async () => {},
  markRead: async () => {},
  markAllRead: async () => {},
  markReadByRef: async () => {},
  soundOn: true,
  toggleSound: () => {},
});

export function useNotifications() {
  return useContext(NotificationContext);
}

const POLL_MS = 60000;
const DROPDOWN_LIMIT = 20;

export default function NotificationProvider({ children }) {
  const { profile, access } = useAdmin();
  const { user } = useAuth();
  const uid = profile?.uid || null;
  const canViewTickets = hasSectionPermission(
    profile?.role || "customer",
    "support_tickets",
    "read",
    access?.permissions
  );

  const [unread, setUnread] = useState(0);
  const [requestUnread, setRequestUnread] = useState(0);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [lastEventSeq, setLastEventSeq] = useState(0);
  const refreshTimerRef = useRef(null);
  const { soundOn, toggleSound, playFor } = useNotificationSound();

  const applyState = useCallback((data) => {
    if (!data || data.success === false) return;
    if (typeof data.unread === "number") setUnread(data.unread);
    if (typeof data.requestUnread === "number") setRequestUnread(data.requestUnread);
    if (Array.isArray(data.notifications)) setItems(data.notifications);
    if (typeof data.total === "number") setTotal(data.total);
  }, []);

  const refresh = useCallback(async () => {
    if (!uid) return;
    try {
      const res = await authFetch(`/api/notifications?limit=${DROPDOWN_LIMIT}`, {}, user);
      applyState(await res.json());
    } catch {
      // Keep last known values; next event/poll/focus retries.
    }
  }, [uid, user, applyState]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current) return;
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      refresh();
    }, 150);
  }, [refresh]);

  useEffect(() => {
    if (!uid) return;
    // Load server state on mount; React's set-state-in-effect rule flags the
    // asynchronous refresh call itself even though its updates are deferred.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    const id = setInterval(refresh, POLL_MS);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(id);
      clearTimeout(refreshTimerRef.current);
      window.removeEventListener("focus", onFocus);
    };
  }, [uid, refresh]);

  useSSE({
    uid,
    channels: [],
    onEvent: (type, data) => {
      if (type === "notification:read") {
        if (typeof data?.unread === "number") setUnread(data.unread);
        if (typeof data?.requestUnread === "number") setRequestUnread(data.requestUnread);
        scheduleRefresh();
        setLastEventSeq((s) => s + 1);
        return;
      }
      if (type !== "notify") return;
      if (data?.notification) playFor(data.notification);
      scheduleRefresh();
      setLastEventSeq((s) => s + 1);
    },
    // Missed notifications while disconnected are reconciled on reconnect.
    onReconnect: refresh,
  });

  // Mark one log row read; when it references a ticket, also mark that
  // ticket read for this staff member so both badges stay in sync.
  const markRead = useCallback(async (id, opts = {}) => {
    if (!uid || !id) return;
    const nid = String(id);
    setItems((prev) => prev.map((n) => (String(n._id) === nid ? { ...n, read: true } : n)));
    try {
      const res = await authFetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [nid] }),
      }, user);
      const data = await res.json();
      if (typeof data.unread === "number") setUnread(data.unread);
      if (typeof data.requestUnread === "number") setRequestUnread(data.requestUnread);
      else refresh();
    } catch {
      refresh();
    }
    if (opts.ticketDbId && canViewTickets) {
      try {
        await adminFetch("/api/admin/support-tickets/read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uid, ticketIds: [String(opts.ticketDbId)] }),
        });
      } catch { /* ticket badge reconciles via its own provider */ }
    }
  }, [uid, user, refresh, canViewTickets]);

  const markAllRead = useCallback(async () => {
    if (!uid) return;
    setUnread(0);
    setRequestUnread(0);
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      const res = await authFetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      }, user);
      const data = await res.json();
      if (typeof data.unread === "number") setUnread(data.unread);
      applyState(data);
    } catch {
      refresh();
    }
    // Bell "mark all" also clears ticket markers so the sidebar ticket
    // badge stays in sync with what was just marked seen.
    if (canViewTickets) {
      try {
        await adminFetch("/api/admin/support-tickets/read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uid, all: true }),
        });
      } catch { /* ticket badge reconciles via its own provider */ }
    }
  }, [uid, user, applyState, refresh, canViewTickets]);

  // Mark every log row for one referenced item as read.
  const markReadByRef = useCallback(async (refType, refId) => {
    if (!uid || !refType || !refId) return;
    const rid = String(refId);
    setItems((prev) => prev.map((n) => (n.refType === refType && String(n.refId) === rid ? { ...n, read: true } : n)));
    try {
      const res = await authFetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refType, refId: rid }),
      }, user);
      const data = await res.json();
      if (typeof data.unread === "number") setUnread(data.unread);
      if (typeof data.requestUnread === "number") setRequestUnread(data.requestUnread);
      else refresh();
    } catch {
      refresh();
    }
  }, [uid, user, refresh]);

  const value = useMemo(
    () => ({ unread, requestUnread, items, total, lastEventSeq, refresh, markRead, markAllRead, markReadByRef, soundOn, toggleSound }),
    [unread, requestUnread, items, total, lastEventSeq, refresh, markRead, markAllRead, markReadByRef, soundOn, toggleSound]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}
