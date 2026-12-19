"use client";

import { useRouter } from "next/navigation";
import { useUserAlerts } from "../components/UserAlertProvider";
import NotificationHistory from "@/app/Component/Notifications/NotificationHistory";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { authJson } from "@/lib/authFetch";
import { CUSTOMER_NOTIFICATION_TABS, isCustomerAllowedNotification } from "@/lib/notificationCategories";

const PAGE_LIMIT = 20;

export default function CustomerNotificationsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { markRead, markReadByRef, markAllRead, refresh, notifSeq } = useUserAlerts();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState("all");

  const load = useCallback(async (targetPage = page, targetFilter = filter) => {
    if (!user?.uid) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(targetPage),
        limit: String(PAGE_LIMIT),
        scope: "customer",
      });
      if (targetFilter === "unread") params.set("unreadOnly", "1");
      else if (targetFilter && targetFilter !== "all") params.set("category", targetFilter);
      const { data } = await authJson(`/api/notifications?${params}`, {}, user);
      if (data.success) {
        setItems((data.notifications || []).filter(isCustomerAllowedNotification));
        setTotalPages(typeof data.totalPages === "number" ? data.totalPages : 1);
        setTotal(typeof data.total === "number" ? data.total : 0);
        setUnreadCount(typeof data.unread === "number" ? data.unread : 0);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [user, page, filter]);

  useEffect(() => {
    // Fetch the initial notification page after authentication resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (user?.uid) load(1, filter);
    else if (!authLoading) setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, authLoading]);

  // A new arrival refreshes the current view (stays on unread rows when
  // that filter is active).
  useEffect(() => {
    // Refresh on each new notification event.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (notifSeq > 0) load(page, filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifSeq]);

  // Safety net: SSE can be missed during reconnects or multi-process
  // deployments. Poll and refresh on focus so the history always catches up
  // with whatever the bell already knows about.
  useEffect(() => {
    if (!user?.uid) return undefined;
    const refresh = () => load(page, filter);
    const id = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
    };
  }, [user?.uid, page, filter, load]);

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
      try { window.sessionStorage.setItem("ab_open_ad_request", String(n.refId)); } catch {}
      router.push(n.link || "/user-dashboard/ad-account-request");
      return;
    }
    await markRead(String(n._id), n.refType === "ticket" && n.refId ? { ticketDbId: String(n.refId) } : undefined);
    setItems((prev) => prev.map((x) => (String(x._id) === String(n._id) ? { ...x, read: true } : x)));
    setUnreadCount((c) => Math.max(0, c - (n.read ? 0 : 1)));
    if (n.refType === "ticket" && n.refId) {
      try { window.sessionStorage.setItem("ab_highlight_ticket", String(n.refId)); } catch {}
      router.push("/user-dashboard/support-tickets");
    } else if (n.refType === "notice" && n.refId) {
      try { window.sessionStorage.setItem("ab_open_notice", String(n.refId)); } catch {}
      router.push(n.link || "/user-dashboard/notices");
    } else if (n.refType === "deposit") {
      router.push(n.link || "/user-dashboard/Payment-History");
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

  if (authLoading) return <div className="max-w-7xl mx-auto px-4 py-10 text-slate-600 font-medium">Loading...</div>;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-8">
        <p className="text-sm text-slate-500 font-medium uppercase tracking-wider">Notifications</p>
        <h1 className="text-3xl font-bold text-slate-900 mt-0.5">Notification History</h1>
        <p className="text-sm text-slate-600 mt-1">Deposit, ticket update, notice, live chat, and ad account request updates.</p>
      </div>
      <NotificationHistory
        items={items}
        loading={loading}
        onSelect={handleSelect}
        onMarkAllRead={handleMarkAll}
        customerOnly
        tabs={CUSTOMER_NOTIFICATION_TABS}
        serverPaging={{ page, totalPages, total, unreadCount, filter, onFilterChange: handleFilterChange, onPageChange: handlePageChange }}
      />
    </div>
  );
}
