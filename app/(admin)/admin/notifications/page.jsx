"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAdmin } from "../components/AdminProvider";
import { useNotifications } from "../components/NotificationProvider";
import NotificationHistory from "@/app/Component/Notifications/NotificationHistory";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { authJson } from "@/lib/authFetch";

const PAGE_LIMIT = 20;

export default function AdminNotificationsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { profile } = useAdmin();
  const uid = profile?.uid || null;
  const { markRead, markReadByRef, markAllRead, refresh, lastEventSeq } = useNotifications();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState("all");

  const load = useCallback(async (targetPage = page, targetFilter = filter) => {
    if (!uid) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(targetPage),
        limit: String(PAGE_LIMIT),
      });
      if (targetFilter === "unread") params.set("unreadOnly", "1");
      else if (targetFilter && targetFilter !== "all") params.set("category", targetFilter);
      const { data } = await authJson(`/api/notifications?${params}`, {}, user);
      if (data.success) {
        setItems(data.notifications || []);
        setTotalPages(typeof data.totalPages === "number" ? data.totalPages : 1);
        setTotal(typeof data.total === "number" ? data.total : 0);
        setUnreadCount(typeof data.unread === "number" ? data.unread : 0);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [uid, page, filter, user]);

  useEffect(() => {
    // Fetch the initial notification page after the authenticated user loads.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (uid) load(1, filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  // A new arrival refreshes the current view.
  useEffect(() => {
    // Refresh on each new notification event.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (lastEventSeq > 0) load(page, filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastEventSeq]);

  // Safety net: the live SSE counter is best-effort (reconnects, multi-process
  // deployments and missed events all happen), so the history page also
  // reconciles against the server on a timer and whenever the tab regains
  // focus. Without this the page can stay empty forever while the bell shows
  // unread rows.
  useEffect(() => {
    if (!uid) return undefined;
    const refresh = () => load(page, filter);
    const id = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
    };
  }, [uid, page, filter, load]);

  const handleFilterChange = (f) => {
    setFilter(f);
    setPage(1);
    load(1, f);
  };

  const handlePageChange = (p) => {
    const next = Math.min(Math.max(1, p), Math.max(1, totalPages));
    setPage(next);
    load(next, filter);
  };

  const handleSelect = async (n) => {
    if (n.refType === "ad_account_request" && n.refId) {
      await markReadByRef("ad_account_request", String(n.refId));
      try { window.sessionStorage.setItem("ab_open_admin_ad_request", String(n.refId)); } catch {}
      router.push("/admin/ad-account-requests");
      return;
    }
    await markRead(String(n._id), n.refType === "ticket" && n.refId ? { ticketDbId: String(n.refId) } : undefined);
    setItems((prev) => prev.map((x) => (String(x._id) === String(n._id) ? { ...x, read: true } : x)));
    setUnreadCount((c) => Math.max(0, c - (n.read ? 0 : 1)));
    if (n.refType === "ticket" && n.refId) {
      try { window.sessionStorage.setItem("ab_open_ticket", String(n.refId)); } catch {}
      router.push("/admin/support-tickets");
    } else if (n.refType === "deposit" && n.refId) {
      try { window.sessionStorage.setItem("ab_open_deposit", String(n.refId)); } catch {}
      router.push("/admin/deposits");
    } else if (n.link) {
      router.push(n.link);
    } else {
      refresh();
      load(page, filter);
    }
  };

  const handleMarkAll = async () => {
    await markAllRead();
    setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    setUnreadCount(0);
    load(page, filter);
  };

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-1">Notifications</h1>
      <p className="text-sm text-slate-500 mb-6">Ticket, deposit, and ad account request updates</p>
      <NotificationHistory
        items={items}
        loading={loading}
        onSelect={handleSelect}
        onMarkAllRead={handleMarkAll}
        serverPaging={{ page, totalPages, total, unreadCount, filter, onFilterChange: handleFilterChange, onPageChange: handlePageChange }}
      />
    </div>
  );
}
