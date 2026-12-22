"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import useSSE from "@/app/Component/Hooks/useSSE";
import useAdAccountRealtime from "@/app/Component/Hooks/useAdAccountRealtime";
import { useUserAlerts } from "./components/UserAlertProvider";
import { authFetch, authJson } from "@/lib/authFetch";
import { formatDate } from "@/lib/dateFormat";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  EllipsisVertical,
  FilePlus,
  LifeBuoy,
  Megaphone,
  Wallet,
  BellRing,
  X,
  ExternalLink,
} from "lucide-react";
import { useNotices } from "@/app/Component/Notices/NoticeProvider";
import { formatNoticeDate } from "@/lib/noticeConstants";
import { useUserCurrency } from "./components/UserCurrencyProvider";
import {
  formatAmount,
  formatUsd,
  getDepositDisplayAmounts,
  usdToUsdt,
} from "@/lib/currency";

const AD_ACCOUNTS_PAGE_SIZE = 4;
const ACTIVITY_PAGE_SIZE = 4;
const DEPOSITS_PAGE_SIZE = 5;
const WALLET_HISTORY_PAGE_SIZE = 5;

function SkeletonCard() {
  return (
    <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 sm:p-5 shadow-sm flex flex-col justify-between animate-pulse">
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="h-2.5 sm:h-3 w-16 sm:w-24 bg-slate-200 rounded" />
          <div className="h-7 w-7 sm:h-9 sm:w-9 bg-slate-200 rounded-lg shrink-0" />
        </div>
        <div className="h-6 sm:h-8 w-20 sm:w-28 bg-slate-200 rounded mt-2.5 sm:mt-4" />
      </div>
      <div className="h-3.5 sm:h-4 w-16 sm:w-20 bg-slate-200 rounded mt-3 sm:mt-4" />
    </div>
  );
}

function SkeletonTable({ rows = 3 }) {
  return (
    <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm animate-pulse">
      <div className="flex items-center justify-between mb-4">
        <div className="h-5 w-32 bg-slate-200 rounded" />
        <div className="h-3 w-16 bg-slate-200 rounded" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center justify-between p-3 rounded-xl bg-slate-50">
            <div className="space-y-2">
              <div className="h-4 w-24 bg-slate-200 rounded" />
              <div className="h-3 w-16 bg-slate-200 rounded" />
            </div>
            <div className="h-5 w-16 bg-slate-200 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

function NoticeWidget({ counts, unreadNotices, onOpenNotices }) {
  if (counts.unread === 0 && counts.pendingAck === 0) return null;

  const latestUnread = unreadNotices[0];

  return (
    <div className="fixed bottom-24 right-4 z-40 sm:bottom-24 sm:right-6 lg:bottom-24 lg:right-8">
      <div className="relative">
        {/* Main widget button */}
        <button
          type="button"
          onClick={onOpenNotices}
          className={`group flex items-center gap-3 rounded-2xl border-2 bg-white px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-xl transition-all duration-200 hover:shadow-2xl hover:-translate-y-0.5 ${
            counts.pendingAck > 0 ? "border-amber-400 ring-2 ring-amber-400/30" : "border-amber-200"
          }`}
          aria-label={`${counts.unread} unread notice${counts.unread !== 1 ? "s" : ""}`}
        >
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            counts.pendingAck > 0 ? 'bg-amber-100 text-amber-600 animate-pulse' : 'bg-amber-50 text-amber-600'
          }`}>
            <BellRing size={20} />
          </div>
          <div className="hidden sm:block text-left min-w-[200px]">
            <p className="text-xs font-semibold text-slate-900">Notices &amp; Announcements</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {counts.pendingAck > 0 ? (
                <>
                  <span className="font-semibold text-amber-700">{counts.pendingAck}</span> notice{counts.pendingAck !== 1 ? 's' : ''} require acknowledgement
                </>
              ) : (
                <>
                  <span className="font-semibold text-amber-700">{counts.unread}</span> unread notice{counts.unread !== 1 ? 's' : ''}
                </>
              )}
            </p>
          </div>
          <ExternalLink size={16} className="text-slate-300 group-hover:text-amber-600 transition-colors" />
        </button>

        {/* Preview tooltip for latest unread notice */}
        {latestUnread && (
          <div className="absolute bottom-full right-0 mb-3 w-80 max-w-[320px] rounded-xl border border-amber-200 bg-white p-3 shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50">
            <div className="flex items-start justify-between gap-2">
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                {latestUnread.type}
              </span>
              <span className="text-[10px] text-slate-400 whitespace-nowrap">
                {formatNoticeDate(latestUnread.publishedAt)}
              </span>
            </div>
            <h3 className="mt-2 font-semibold text-slate-900 text-sm line-clamp-1">{latestUnread.title}</h3>
            <p className="mt-1 text-[11px] text-slate-500 line-clamp-2">
              {(latestUnread.message
                ? latestUnread.message.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
                : 'No message content') + '...'}
            </p>
            {latestUnread.requireAcknowledgement && (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-700">
                <BellRing size={10} /> Acknowledgement required
              </span>
            )}
            <div className="mt-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onOpenNotices}
                className="w-full text-center text-xs font-semibold text-amber-700 hover:text-amber-900"
              >
                View all notices →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const statusBadge = (status) => {
  const colors = {
    pending: "bg-amber-50 text-amber-700",
    approved: "bg-emerald-50 text-emerald-700",
    rejected: "bg-red-50 text-red-700",
  };
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${colors[status] || "bg-slate-50 text-slate-600"}`}>
      {status}
    </span>
  );
};

// Greeting follows the client's local clock and is recomputed every minute so
// it rolls over automatically at 11:01 AM, 4:01 PM without a page reload.
function greetingForDate(date) {
  const hour = date.getHours();
  const minute = date.getMinutes();
  // 12:00 AM – 11:00 AM: Good Morning (0:00-11:00)
  if (hour < 11 || (hour === 11 && minute === 0)) return "Good Morning";
  // 11:01 AM – 04:00 PM: Good Afternoon (11:01-16:00)
  if (hour < 16 || (hour === 16 && minute === 0)) return "Good Afternoon";
  // 04:01 PM – 11:59 PM: Good Evening (16:01-23:59)
  return "Good Evening";
}

function useTimeGreeting() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const interval = setInterval(update, 60 * 1000);
    const onVisible = () => { if (!document.hidden) update(); };
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return greetingForDate(now);
}

const SPENDING_PERIODS = ["Daily", "Weekly", "Monthly", "Quarterly", "Yearly"];
const PERIOD_BUCKETS = { Daily: 7, Weekly: 8, Monthly: 12, Quarterly: 8, Yearly: 5 };

function startOfBucket(date, period) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  if (period === "Weekly") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (period === "Monthly") d.setDate(1);
  if (period === "Quarterly") { d.setMonth(Math.floor(d.getMonth() / 3) * 3); d.setDate(1); }
  if (period === "Yearly") { d.setMonth(0); d.setDate(1); }
  return d;
}

function shiftBucket(date, delta, period) {
  const d = new Date(date);
  if (period === "Daily") d.setDate(d.getDate() + delta);
  else if (period === "Weekly") d.setDate(d.getDate() + delta * 7);
  else if (period === "Monthly") d.setMonth(d.getMonth() + delta);
  else if (period === "Quarterly") d.setMonth(d.getMonth() + delta * 3);
  else d.setFullYear(d.getFullYear() + delta);
  return d;
}

function bucketLabel(date, period) {
  const d = new Date(date);
  if (period === "Daily" || period === "Weekly") {
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
  if (period === "Monthly") return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
  if (period === "Quarterly") return `Q${Math.floor(d.getMonth() / 3) + 1} ${String(d.getFullYear()).slice(-2)}`;
  return String(d.getFullYear());
}

// Buckets real top-up records (approved wallet deposits + ad-account top-ups)
// into the selected window. Zero-value buckets are real "no activity" periods.
function buildSpendingSeries(events, period) {
  const buckets = [];
  let cursor = startOfBucket(new Date(), period);
  for (let i = 0; i < PERIOD_BUCKETS[period]; i += 1) {
    buckets.unshift(cursor);
    cursor = shiftBucket(cursor, -1, period);
  }
  const totals = new Map(buckets.map((start) => [start.getTime(), 0]));
  events.forEach((event) => {
    const date = new Date(event.createdAt);
    const amount = Number(event.amount || 0);
    if (!amount || Number.isNaN(date.getTime())) return;
    const key = startOfBucket(date, period).getTime();
    if (totals.has(key)) totals.set(key, totals.get(key) + Math.abs(amount));
  });
  return buckets.map((start) => ({
    key: start.getTime(),
    label: bucketLabel(start, period),
    value: totals.get(start.getTime()) || 0,
  }));
}

function SpendingChart({ series, adSpend, average }) {
  const width = 720;
  const height = 220;
  const pad = { left: 46, right: 12, top: 12, bottom: 28 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const maxValue = Math.max(...series.map((s) => s.value), adSpend, 1);
  const yMax = Math.max(Math.ceil((maxValue * 1.15) / 500) * 500, 500);
  const x = (i) => pad.left + (i * plotWidth) / Math.max(series.length - 1, 1);
  const y = (value) => pad.top + (1 - value / yMax) * plotHeight;
  const line = series.map((s, i) => `${x(i)},${y(s.value)}`).join(" ");
  const area = `${pad.left},${pad.top + plotHeight} ${line} ${x(series.length - 1)},${pad.top + plotHeight}`;
  const labelEvery = Math.ceil(series.length / 7);

  return (
    <div className="w-full overflow-hidden">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Top-up and ad spend overview">
        <defs>
          <linearGradient id="adBuzzSpendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const value = yMax * fraction;
          const yPos = y(value);
          return (
            <g key={fraction}>
              <line x1={pad.left} x2={width - pad.right} y1={yPos} y2={yPos} stroke="#e2e8f0" strokeWidth="1" />
              <text x={pad.left - 8} y={yPos + 3} textAnchor="end" className="fill-slate-400" fontSize="10">
                {value >= 1000 ? `$${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}k` : `$${Math.round(value)}`}
              </text>
            </g>
          );
        })}
        <polygon points={area} fill="url(#adBuzzSpendFill)" />
        <polyline points={line} fill="none" stroke="#0284c7" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {adSpend > 0 && (
          <line x1={pad.left} x2={width - pad.right} y1={y(adSpend)} y2={y(adSpend)} stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="5 4" />
        )}
        {average > 0 && (
          <line x1={pad.left} x2={width - pad.right} y1={y(average)} y2={y(average)} stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="3 4" />
        )}
        {series.map((bucket, i) => (
          i % labelEvery === 0 || i === series.length - 1 ? (
            <text key={bucket.key} x={x(i)} y={height - 8} textAnchor="middle" className="fill-slate-400" fontSize="10">
              {bucket.label}
            </text>
          ) : null
        ))}
      </svg>
    </div>
  );
}

function Panel({ title, action, children, footer = null, className = "", bodyClassName = "p-3 sm:p-4" }) {
  return (
    <section className={`overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col ${className}`}>
      <div className="flex min-h-[46px] flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-slate-100 px-3.5 py-2.5 sm:px-4 sm:py-3">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {action}
      </div>
      <div className={`flex-1 ${bodyClassName}`}>{children}</div>
      {footer}
    </section>
  );
}

function PanelPagination({ page, totalItems, pageSize, onPageChange, label }) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems === 0) return null;
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);

  return (
    <div className="mt-auto border-t border-slate-100 bg-slate-50/60 px-3.5 py-2 sm:px-4 sm:py-2.5 flex flex-wrap items-center justify-between gap-2">
      <span className="text-[11px] text-slate-500 tabular-nums">
        Showing {start}–{end} of {totalItems}
      </span>
      {totalPages > 1 ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            aria-label={`Previous page of ${label}`}
            className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <ChevronLeft size={13} />
            <span>Prev</span>
          </button>
          <span className="px-1.5 text-[11px] font-semibold text-slate-600 tabular-nums">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            aria-label={`Next page of ${label}`}
            className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span>Next</span>
            <ChevronRight size={13} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

function PanelLink({ onClick, children }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary transition hover:text-primary-700 hover:underline">
      {children} <ArrowUpRight size={13} />
    </button>
  );
}

export default function UserDashboardPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();
  const uid = user?.uid;
  const settings = useSettings();
  const defaultDollarRate = settings?.dollarRate || 129;
  const greeting = useTimeGreeting();
  const [period, setPeriod] = useState("Monthly");
  const [adAccountsPage, setAdAccountsPage] = useState(1);
  const [overviewPage, setOverviewPage] = useState(1);
  const [activityPage, setActivityPage] = useState(1);
  const [depositsPage, setDepositsPage] = useState(1);
  const [walletPage, setWalletPage] = useState(1);
  const { ticketUnread } = useUserAlerts();
  const { counts, refresh: refreshNotices } = useNotices();
  const {
    dashboard: currencyDashboard,
    isLoading: currencyLoading,
    isGlobal,
    usdtRate,
    conversionLabel,
  } = useUserCurrency();

  // Fetch unread/pending-acknowledgement notices for the widget preview
  const [unreadNotices, setUnreadNotices] = useState([]);
  useEffect(() => {
    if (!uid) return;
    authFetch(`/api/notices?needsAction=1&limit=5`, {}, user)
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setUnreadNotices(data.notices || []);
      })
      .catch(() => {});
  }, [uid, user, counts.unread, counts.pendingAck, counts.total]);

  const handleOpenNotices = () => {
    router.push("/user-dashboard/notices");
  };

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return '0.00';
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const dashboardQuery = useQuery({
    queryKey: ["user", "dashboard", uid],
    queryFn: async () => {
      const res = await fetch(`/api/user/dashboard?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load dashboard.");
      return data.dashboard;
    },
    enabled: Boolean(uid),
    refetchInterval: 60000,
  });
  const dashboard = dashboardQuery.data || { availableBalance: 0, accountStatus: "active" };

  const depositsQuery = useQuery({
    queryKey: ["user", "deposits", uid],
    queryFn: async () => {
      const res = await fetch(`/api/user/deposit?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (!data.success) throw new Error("Failed to load deposits");
      return data.deposits || [];
    },
    enabled: Boolean(uid),
  });
  const deposits = depositsQuery.data || [];

  const adAccountsQuery = useQuery({
    queryKey: ["user", "ad-accounts", uid],
    queryFn: async () => {
      const res = await authFetch(`/api/user/ad-accounts?uid=${encodeURIComponent(uid)}`, {}, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load ad accounts");
      return data.adAccounts || [];
    },
    enabled: Boolean(uid) && Boolean(user),
    // Targeted account changes stream via useAdAccountRealtime below; slow
    // 5m interval acts only as a safety fallback if SSE was disconnected.
    refetchInterval: 300000,
  });
  const adAccounts = adAccountsQuery.data || [];

  // Real transaction history: powers the spending chart and recent activity.
  const balanceLogsQuery = useQuery({
    queryKey: ["user", "balance-logs", uid],
    queryFn: async () => {
      const res = await fetch(`/api/user/balance-logs?uid=${encodeURIComponent(uid)}&limit=1000`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load transactions");
      return data.logs || [];
    },
    enabled: Boolean(uid),
    refetchInterval: 60000,
  });
  const balanceLogs = balanceLogsQuery.data || [];

  // Tickets and account requests drive "Needs attention" / "Waiting on you".
  const ticketsQuery = useQuery({
    queryKey: ["user", "support-tickets", uid],
    queryFn: async () => {
      const res = await fetch(`/api/user/support-tickets?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load tickets");
      return data.tickets || [];
    },
    enabled: Boolean(uid),
    refetchInterval: 60000,
  });
  const tickets = ticketsQuery.data || [];

  const requestsQuery = useQuery({
    queryKey: ["user", "ad-account-requests", uid],
    queryFn: async () => {
      const { ok, data } = await authJson("/api/user/ad-account-requests?limit=50", {}, user);
      if (!ok || !data?.success) return [];
      return data.requests || [];
    },
    enabled: Boolean(uid) && Boolean(user),
    refetchInterval: 60000,
  });
  const requests = requestsQuery.data || [];

  const userDollarRate = dashboard?.dollarRate || null;
  const effectiveRate = userDollarRate || defaultDollarRate;
  const currencyPending = currencyLoading && !currencyDashboard;
  const isLoading =
    loading ||
    currencyPending ||
    (dashboardQuery.isLoading && depositsQuery.isLoading && adAccountsQuery.isLoading);
  const error = dashboardQuery.isError ? dashboardQuery.error.message : "";

  useAdAccountRealtime({
    uid,
    queryClient,
    queryKey: ["user", "ad-accounts", uid],
  });

  useSSE({
    uid,
    onEvent: (type) => {
      if (type === "balance") {
        queryClient.invalidateQueries({ queryKey: ["user", "dashboard", uid] });
      }
      if (type === "balance" || type === "deposit") {
        queryClient.invalidateQueries({ queryKey: ["user", "deposits", uid] });
      }
      if (type === "balance" || type === "deposit" || type === "ad_account_topup") {
        queryClient.invalidateQueries({ queryKey: ["user", "balance-logs", uid] });
      }
      if (type === "ticket" || type === "notify") {
        queryClient.invalidateQueries({ queryKey: ["user", "support-tickets", uid] });
        queryClient.invalidateQueries({ queryKey: ["user", "ad-account-requests", uid] });
      }
    },
  });

  if (loading) return <div className="py-10 text-slate-600 font-medium">Loading dashboard...</div>;

  if (!user) {
    return (<div className="py-10 text-center"><h1 className="text-2xl font-bold text-slate-900">User Dashboard</h1><p className="mt-2 text-slate-600">Please login to view your dashboard.</p></div>);
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <div className="h-3 w-24 bg-slate-200 rounded animate-pulse" />
          <div className="h-7 w-48 bg-slate-200 rounded mt-2 animate-pulse" />
          <div className="h-4 w-64 max-w-full bg-slate-200 rounded mt-2 animate-pulse" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <SkeletonTable rows={3} />
          <SkeletonTable rows={3} />
        </div>
      </div>
    );
  }

  const totalBudget = adAccounts.reduce((s, a) => s + Number(a.metaSpendCap || a.spendCap || 0), 0);
  const totalSpent = adAccounts.reduce((s, a) => {
    const spent = a.metaStatus != null ? Number(a.metaAmountSpent || 0) : Number(a.spent || 0);
    return s + spent;
  }, 0);

  // Every figure below comes from the existing APIs — no mock business data.
  const topUpEvents = [
    ...balanceLogs
      .filter((log) => log.type === "ad_account_topup")
      .map((log) => ({ _id: log._id, createdAt: log.createdAt, amount: Math.abs(Number(log.amount || 0)) })),
    ...deposits
      .filter((deposit) => deposit.status === "approved")
      .map((deposit) => ({
        _id: deposit._id,
        createdAt: deposit.createdAt,
        amount: Number(deposit.creditedUSD ?? deposit.amount ?? 0),
      })),
  ];
  const spendingSeries = buildSpendingSeries(topUpEvents, period);
  const topUpTotal = spendingSeries.reduce((sum, bucket) => sum + bucket.value, 0);
  const activeBuckets = spendingSeries.filter((bucket) => bucket.value > 0).length;
  const averageTopUp = activeBuckets ? topUpTotal / activeBuckets : 0;

  const attentionItems = [];
  if (dashboard.accountStatus === "frozen") {
    attentionItems.push({
      label: "Account frozen",
      detail: dashboard.freezeReason || "Contact support to restore access.",
      href: "/user-dashboard/support-tickets",
    });
  }
  adAccounts.filter((account) => account.syncStatus === "error").slice(0, 2).forEach((account) => {
    attentionItems.push({
      label: `Sync issue: ${account.metaAccountName || account.name || account.accountId || "Ad account"}`,
      detail: "This account could not sync. Refresh it from the ad accounts page.",
      href: "/user-dashboard/ad-account",
    });
  });
  if (ticketUnread > 0) {
    attentionItems.push({
      label: `${ticketUnread} unread ticket ${ticketUnread === 1 ? "reply" : "replies"}`,
      detail: "A support agent replied to one of your tickets.",
      href: "/user-dashboard/support-tickets",
    });
  }

  const waitingTickets = tickets.filter((ticket) => ["support_agent_reply", "replied"].includes(ticket.status));
  const infoRequests = requests.filter((request) => request.status === "more_info_required");

  const activity = [
    ...deposits.map((deposit) => {
      const display = getDepositDisplayAmounts(deposit, usdtRate);
      return {
        _id: deposit._id,
        label: "Deposit",
        detail: `${deposit.transactionRef || (deposit.paymentMethod || "bank transfer").replace(/_/g, " ")} · ${formatDate(deposit.createdAt)}`,
        amount: Number(deposit.creditedUSD ?? deposit.amount ?? 0),
        usdtAmount: display.isGlobal ? display.amountUSDT : null,
        createdAt: deposit.createdAt,
        href: "/user-dashboard/Payment-History",
      };
    }),
    ...balanceLogs.filter((log) => log.type === "ad_account_topup").map((log) => ({
      _id: log._id,
      label: "Top-up",
      detail: `${log.description || "Ad account top-up"} · ${formatDate(log.createdAt)}`,
      amount: Math.abs(Number(log.amount || 0)),
      createdAt: log.createdAt,
      href: "/user-dashboard/balance-history",
    })),
  ]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const quickActions = [
    { label: "Make Wallet Deposit", hint: "Add funds to your wallet", icon: Wallet, href: "/user-dashboard/deposits", tone: "bg-blue-50 text-blue-600" },
    { label: "Ad Account Topup", hint: "Add budget to an ad account", icon: Megaphone, href: "/user-dashboard/ad-account", tone: "bg-emerald-50 text-emerald-600" },
    { label: "Account Request", hint: "Request a new ad account", icon: FilePlus, href: "/user-dashboard/ad-account-request", tone: "bg-purple-50 text-purple-600" },
    { label: "Open Tickets", hint: "Conversations with our team", icon: LifeBuoy, href: "/user-dashboard/support-tickets", tone: "bg-amber-50 text-amber-600" },
  ];

  // Build wallet balance history from balance logs (excluding ad_account_topup which goes to spending chart)
  const walletHistory = balanceLogs
    .filter((log) => log.type !== "ad_account_topup")
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const paginate = (items, page, pageSize) => {
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  };

  const pagedAdAccounts = paginate(adAccounts, adAccountsPage, AD_ACCOUNTS_PAGE_SIZE);
  const pagedOverviewAccounts = paginate(adAccounts, overviewPage, AD_ACCOUNTS_PAGE_SIZE);
  const pagedActivity = paginate(activity, activityPage, ACTIVITY_PAGE_SIZE);
  const pagedDeposits = paginate(deposits, depositsPage, DEPOSITS_PAGE_SIZE);
  const pagedWalletHistory = paginate(walletHistory, walletPage, WALLET_HISTORY_PAGE_SIZE);

  return (
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
              Hello, {greeting} {dashboard.displayName || user.displayName || user.email?.split('@')[0] || 'Client'}
            </h1>
            <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-slate-600">Manage your ad accounts, balance and requests efficiently.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
            {error && <div className="bg-red-50 text-red-600 px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg border border-red-200 text-xs sm:text-sm">{error}</div>}
            <button type="button" onClick={() => router.push("/user-dashboard/profile")}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 sm:py-2 text-xs font-medium text-slate-600 shadow-xs transition-colors duration-200 hover:border-secondary/50 hover:text-primary-700">
              Profile settings <ChevronRight size={14} />
            </button>
          </div>
        </div>

      {/* Notice Widget - Fixed corner widget for unread notices */}
      <NoticeWidget counts={counts} unreadNotices={unreadNotices} onOpenNotices={handleOpenNotices} />

      {/* Quick Actions - Compact 2x2 grid on mobile, 4 cols on desktop */}
      <Panel title="Quick Actions" bodyClassName="p-2 sm:p-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
          {quickActions.map(({ label, hint, icon: Icon, href, tone }) => (
            <button key={label} type="button" onClick={() => router.push(href)}
              className="group flex items-center gap-2 sm:gap-3 rounded-xl border border-slate-100 sm:border-transparent bg-slate-50/50 sm:bg-transparent px-2.5 py-2.5 sm:px-3 sm:py-3 text-left transition-all duration-200 hover:border-slate-200 hover:bg-slate-50 hover:shadow-sm h-full">
              <span className={`flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-105 ${tone}`}>
                <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs sm:text-sm font-semibold text-slate-900 leading-tight">{label}</span>
                <span className="mt-0.5 hidden sm:block truncate text-xs text-slate-500">{hint}</span>
              </span>
              <ChevronRight size={14} className="hidden sm:block shrink-0 text-slate-300 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-primary" />
            </button>
          ))}
        </div>
      </Panel>

      {/* Stat Cards — Compact 2-column grid on mobile, 4 columns on desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5">
        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 sm:p-4 lg:p-6 shadow-sm flex flex-col justify-between transition-all duration-200 hover:border-slate-300 hover:shadow-md">
          <div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider leading-tight">Wallet Balance</span>
              <span className="p-1.5 sm:p-2 bg-blue-50 rounded-lg text-blue-600 shrink-0">
                <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>
              </span>
            </div>
            {isGlobal ? (
              <>
                <div className="text-lg sm:text-2xl lg:text-3xl font-bold text-slate-900 mt-2 sm:mt-3.5 tabular-nums break-words">
                  {formatAmount(usdToUsdt(dashboard.availableBalance, usdtRate))} <span className="text-xs sm:text-base lg:text-lg text-slate-500 font-semibold">USDT</span>
                </div>
                <div className="mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-slate-500 tabular-nums" title={conversionLabel}>
                  ≈ {formatUsd(dashboard.availableBalance)} USD
                </div>
              </>
            ) : (
              <div className="text-lg sm:text-2xl lg:text-3xl font-bold text-slate-900 mt-2 sm:mt-3.5 tabular-nums break-words">${formatMoney(dashboard.availableBalance)}</div>
            )}
          </div>
          <div className="mt-2.5 sm:mt-4 text-[10px] sm:text-xs font-medium text-blue-600 bg-blue-50/50 py-1 sm:py-1.5 px-2 sm:px-3 rounded-md w-max max-w-full truncate">Available for top-up</div>
        </div>

        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 sm:p-4 lg:p-6 shadow-sm flex flex-col justify-between transition-all duration-200 hover:border-slate-300 hover:shadow-md">
          <div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider leading-tight">Total Accounts</span>
              <span className="p-1.5 sm:p-2 bg-purple-50 rounded-lg text-purple-600 shrink-0">
                <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 7v10c0 2.21 3.58 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.58 4 8 4s8-1.79 8-4M4 7c0-2.21 3.58-4 8-4s8 1.79 8 4m0 5c0 2.21-3.58 4-8 4s-8-1.79-8-4" /></svg>
              </span>
            </div>
            <div className="text-lg sm:text-2xl lg:text-3xl font-bold text-slate-900 mt-2 sm:mt-3.5 tabular-nums">{adAccounts.length} <span className="text-xs sm:text-base lg:text-lg text-slate-400 font-normal">Accounts</span></div>
          </div>
          <div className="mt-2.5 sm:mt-4 text-[10px] sm:text-xs font-medium text-purple-600 bg-purple-50/50 py-1 sm:py-1.5 px-2 sm:px-3 rounded-md w-max max-w-full truncate">{adAccounts.filter(a => a.status === "active").length} Active</div>
        </div>

        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 sm:p-4 lg:p-6 shadow-sm flex flex-col justify-between transition-all duration-200 hover:border-slate-300 hover:shadow-md">
          <div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider leading-tight">Remaining Balance</span>
              <span className="p-1.5 sm:p-2 bg-emerald-50 rounded-lg text-emerald-600 shrink-0">
                <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              </span>
            </div>
            <div className="text-lg sm:text-2xl lg:text-3xl font-bold text-slate-900 mt-2 sm:mt-3.5 tabular-nums break-words">${formatMoney(totalBudget - totalSpent)}</div>
          </div>
          <div className="mt-2.5 sm:mt-4 text-[10px] sm:text-xs font-medium text-emerald-600 bg-emerald-50/50 py-1 sm:py-1.5 px-2 sm:px-3 rounded-md w-max max-w-full truncate">Balance</div>
        </div>

        <div className="bg-white rounded-xl sm:rounded-2xl border-2 border-amber-500/30 p-3 sm:p-4 lg:p-6 shadow-sm flex flex-col justify-between relative overflow-hidden transition-all duration-200 hover:shadow-md">
          <div className="absolute top-0 right-0 w-20 h-20 sm:w-24 sm:h-24 bg-amber-500/5 rounded-full -mr-5 -mt-5"></div>
          <div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-semibold text-amber-600 uppercase tracking-wider leading-tight">Conversion Rate</span>
              <span className="p-1.5 sm:p-2 bg-amber-50 rounded-lg text-amber-600 shrink-0">
                <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              </span>
            </div>
            <div className="text-base sm:text-xl lg:text-2xl font-bold text-slate-900 mt-2 sm:mt-3.5 tabular-nums leading-snug">
              {isGlobal ? conversionLabel : `${effectiveRate} BDT = 1 USD`}
            </div>
          </div>
          <div className="mt-2.5 sm:mt-4 text-[10px] sm:text-xs font-semibold text-amber-700 bg-amber-50 py-1 sm:py-1.5 px-2 sm:px-3 rounded-md w-max max-w-full truncate">
            {isGlobal ? "USDT Rate" : "Exchange Rate"}
          </div>
        </div>
      </div>

      {dashboard.accountStatus === 'frozen' && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 sm:p-4 flex items-center gap-3 text-xs sm:text-sm text-red-700">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
          <div><span className="font-semibold">Account Frozen:</span> {dashboard.freezeReason || 'Contact support.'}</div>
        </div>
      )}

      {/* Main Dashboard Sections */}
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <Panel
            title="Spending (USD)"
            className="xl:col-span-2"
            action={
              <div className="flex flex-wrap items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 max-w-full">
                {SPENDING_PERIODS.map((option) => (
                  <button key={option} type="button" onClick={() => setPeriod(option)}
                    className={`rounded-md px-2 py-1 text-[10px] sm:text-[11px] font-medium transition-all duration-200 ${
                      period === option ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                    }`}>
                    {option}
                  </button>
                ))}
              </div>
            }
          >
            <div className="mb-3 flex flex-wrap items-center gap-x-4 sm:gap-x-6 gap-y-1.5">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-sky-500" />
                <span className="text-xs text-slate-500">Top up</span>
                <span className="text-xs sm:text-sm font-semibold text-slate-900 tabular-nums">${formatMoney(topUpTotal)}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                <span className="text-xs text-slate-500">Ad spend</span>
                <span className="text-xs sm:text-sm font-semibold text-slate-900 tabular-nums">${formatMoney(totalSpent)}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-slate-400" />
                <span className="text-xs text-slate-500">Avg</span>
                <span className="text-xs sm:text-sm font-semibold text-slate-900 tabular-nums">${formatMoney(averageTopUp)}</span>
              </div>
            </div>
            <SpendingChart series={spendingSeries} adSpend={totalSpent} average={averageTopUp} />
          </Panel>

          <div className="flex flex-col gap-5">
            <Panel title="Needs attention">
              {attentionItems.length === 0 ? (
                <div className="flex min-h-[120px] sm:min-h-[132px] flex-col items-center justify-center text-center">
                  <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                    <CircleCheck size={18} />
                  </span>
                  <p className="text-sm font-semibold text-slate-900">You&apos;re all caught up</p>
                  <p className="mt-1 text-xs text-slate-500">Nothing needs your attention right now.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {attentionItems.map((item) => (
                    <button key={item.label} type="button" onClick={() => router.push(item.href)}
                      className="flex w-full items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 text-left transition-colors duration-200 hover:bg-slate-50">
                      <CircleAlert size={15} className="mt-0.5 shrink-0 text-amber-500" />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-slate-900">{item.label}</span>
                        <span className="mt-0.5 block text-[11px] text-slate-500">{item.detail}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title="Waiting on you">
              {waitingTickets.length === 0 && infoRequests.length === 0 ? (
                <div className="flex min-h-[52px] items-center gap-2.5 py-1.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                    <CircleCheck size={15} />
                  </span>
                  <p className="text-xs font-medium text-emerald-700">All good; nothing needs your attention.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {waitingTickets.length > 0 && (
                    <button type="button" onClick={() => router.push("/user-dashboard/support-tickets")}
                      className="flex w-full items-center gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 text-left transition-colors duration-200 hover:bg-slate-50">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-purple-50 text-purple-600"><LifeBuoy size={14} /></span>
                      <span className="min-w-0 flex-1 text-xs text-slate-700">
                        <strong className="font-semibold text-slate-900">{waitingTickets.length}</strong> ticket{waitingTickets.length === 1 ? "" : "s"} waiting for your reply
                      </span>
                      <ChevronRight size={14} className="shrink-0 text-slate-400" />
                    </button>
                  )}
                  {infoRequests.length > 0 && (
                    <button type="button" onClick={() => router.push("/user-dashboard/ad-account-request")}
                      className="flex w-full items-center gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 text-left transition-colors duration-200 hover:bg-slate-50">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600"><FilePlus size={14} /></span>
                      <span className="min-w-0 flex-1 text-xs text-slate-700">
                        <strong className="font-semibold text-slate-900">{infoRequests.length}</strong> account request{infoRequests.length === 1 ? "" : "s"} need more info
                      </span>
                      <ChevronRight size={14} className="shrink-0 text-slate-400" />
                    </button>
                  )}
                </div>
              )}
            </Panel>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3 auto-rows-fr items-stretch">
          <Panel
            title="Ad accounts"
            className="h-full"
            bodyClassName="px-2 py-1"
            action={
              <div className="flex items-center gap-1">
                <PanelLink onClick={() => router.push("/user-dashboard/ad-account")}>View all</PanelLink>
                <button type="button" onClick={() => router.push("/user-dashboard/ad-account")} aria-label="Ad account options"
                  className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600">
                  <EllipsisVertical size={16} />
                </button>
              </div>
            }
            footer={
              <PanelPagination
                page={adAccountsPage}
                totalItems={adAccounts.length}
                pageSize={AD_ACCOUNTS_PAGE_SIZE}
                onPageChange={setAdAccountsPage}
                label="Ad accounts"
              />
            }
          >
            {adAccounts.length === 0 ? (
              <p className="px-2 py-8 text-center text-xs text-slate-500">No ad accounts yet.</p>
            ) : (
              pagedAdAccounts.map((account) => {
                const spent = account.metaStatus != null ? Number(account.metaAmountSpent || 0) : Number(account.spent || 0);
                const remaining = account.remainingBalance != null
                  ? Number(account.remainingBalance)
                  : Number(account.metaSpendCap ?? account.spendCap ?? 0) - spent;
                return (
                  <button key={account._id} type="button" onClick={() => router.push("/user-dashboard/ad-account")}
                    className="flex w-full items-center justify-between gap-3 border-b border-slate-50 px-2 py-2.5 text-left last:border-0 transition-colors duration-200 hover:bg-slate-50/70">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600"><Megaphone size={13} /></span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-slate-900">{account.metaAccountName || account.name || account.accountId || "Ad account"}</span>
                        <span className="mt-0.5 block truncate text-[11px] text-slate-500">Spent ${formatMoney(spent)} this month</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="block text-xs font-semibold text-slate-900">${formatMoney(remaining)}</span>
                      <span className="block text-[11px] text-slate-400">balance</span>
                    </span>
                  </button>
                );
              })
            )}
          </Panel>

          <Panel
            title="Recent activity"
            className="h-full"
            bodyClassName="px-2 py-1"
            action={<PanelLink onClick={() => router.push("/user-dashboard/balance-history")}>Statement</PanelLink>}
            footer={
              <PanelPagination
                page={activityPage}
                totalItems={activity.length}
                pageSize={ACTIVITY_PAGE_SIZE}
                onPageChange={setActivityPage}
                label="Recent activity"
              />
            }
          >
            {activity.length === 0 ? (
              <p className="px-2 py-8 text-center text-xs text-slate-500">No recent activity yet.</p>
            ) : (
              pagedActivity.map((item) => (
                <button key={`${item.label}-${item._id}`} type="button" onClick={() => router.push(item.href)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-200 hover:bg-slate-50">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${item.label === "Deposit" ? "bg-emerald-50 text-emerald-600" : "bg-blue-50 text-blue-600"}`}>
                      {item.label === "Deposit" ? <Wallet size={13} /> : <ArrowUpRight size={13} />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-slate-900">{item.label}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-slate-500">{item.detail}</span>
                    </span>
                  </span>
                  {isGlobal ? (
                    <span
                      className="shrink-0 text-right text-xs font-semibold text-emerald-600 tabular-nums"
                      title={`≈ ${formatUsd(item.amount)} USD`}
                    >
                      {formatAmount(item.usdtAmount ?? usdToUsdt(item.amount, usdtRate))} USDT
                    </span>
                  ) : (
                    <span className="shrink-0 text-xs font-semibold text-emerald-600 tabular-nums">${formatMoney(item.amount)}</span>
                  )}
                </button>
              ))
            )}
          </Panel>

          <Panel
            title="Ad Account Overview"
            className="h-full md:col-span-2 xl:col-span-1"
            bodyClassName="px-2 py-1"
            action={<PanelLink onClick={() => router.push("/user-dashboard/ad-account")}>View all</PanelLink>}
            footer={
              <PanelPagination
                page={overviewPage}
                totalItems={adAccounts.length}
                pageSize={AD_ACCOUNTS_PAGE_SIZE}
                onPageChange={setOverviewPage}
                label="Ad Account Overview"
              />
            }
          >
            {adAccounts.length === 0 ? (
              <p className="px-2 py-8 text-center text-xs text-slate-500">No ad accounts yet.</p>
            ) : (
              pagedOverviewAccounts.map((account) => {
                const spent = account.metaStatus != null ? Number(account.metaAmountSpent || 0) : Number(account.spent || 0);
                const budget = account.metaSpendCap ?? account.spendCap ?? 0;
                const remaining = account.remainingBalance != null ? Number(account.remainingBalance) : Number(budget) - spent;
                const pct = budget > 0 ? (spent / Number(budget)) * 100 : 0;
                return (
                  <div key={account._id} className="border-b border-slate-50 px-2 py-2.5 last:border-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-semibold text-slate-900 truncate">{account.metaAccountName || account.name || account.accountId || "Ad account"}</span>
                      <span className="text-xs font-medium text-emerald-600 whitespace-nowrap tabular-nums">${formatMoney(remaining)} left</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-500 transition-all duration-300" style={{ width: `${Math.min(pct, 100)}%` }} />
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] text-slate-500 tabular-nums">
                      <span>Spent: ${formatMoney(spent)}</span>
                      <span>Budget: ${formatMoney(budget)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </Panel>
        </div>
      </div>

      {/* Bottom Section: Recent Deposits (Left) & Wallet Balance History (Right) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 auto-rows-fr items-stretch">
        {/* Recent Deposits */}
        <Panel
          title="Recent Deposits"
          className="h-full"
          action={<PanelLink onClick={() => router.push("/user-dashboard/deposits")}>View All</PanelLink>}
          footer={
            <PanelPagination
              page={depositsPage}
              totalItems={deposits.length}
              pageSize={DEPOSITS_PAGE_SIZE}
              onPageChange={setDepositsPage}
              label="Recent Deposits"
            />
          }
        >
          {deposits.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">No deposits registered yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <th className="pb-2 pr-3">Date</th>
                    <th className="pb-2 pr-3 text-right">Amount</th>
                    <th className="pb-2 pr-3">Method</th>
                    <th className="pb-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {pagedDeposits.map((deposit) => {
                    const display = getDepositDisplayAmounts(deposit, usdtRate);
                    return (
                      <tr key={deposit._id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-2.5 pr-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(deposit.createdAt)}</td>
                        <td className="py-2.5 pr-3 text-right font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                          {isGlobal ? (
                            <>
                              <span className="block">{formatAmount(display.amountUSDT)} USDT</span>
                              <span className="block text-[10px] font-normal text-slate-400">
                                ≈ {formatUsd(display.usdAmount)} USD
                              </span>
                            </>
                          ) : (
                            `$${formatMoney(deposit.amount)}`
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-slate-600 capitalize whitespace-nowrap">{(deposit.paymentMethod || "bank_transfer").replace(/_/g, " ")}</td>
                        <td className="py-2.5">{statusBadge(deposit.status)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {/* Wallet Balance History */}
        <Panel
          title="Wallet Balance History"
          className="h-full"
          action={<PanelLink onClick={() => router.push("/user-dashboard/balance-history")}>Statement</PanelLink>}
          footer={
            <PanelPagination
              page={walletPage}
              totalItems={walletHistory.length}
              pageSize={WALLET_HISTORY_PAGE_SIZE}
              onPageChange={setWalletPage}
              label="Wallet Balance History"
            />
          }
        >
          {walletHistory.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">No balance history yet.</p>
          ) : (
            <div className="space-y-2">
              {pagedWalletHistory.map((log) => {
                const isCredit = Number(log.amount || 0) > 0;
                const typeLabels = {
                  wallet_deposit: "Wallet Deposit",
                  wallet_withdrawal: "Withdrawal",
                  ad_account_topup: "Ad Account Top-up",
                  ad_account_refund: "Ad Account Refund",
                  balance_adjustment: "Balance Adjustment",
                  manual_adjustment: "Manual Adjustment",
                };
                const label = typeLabels[log.type] || (log.type || "Transaction").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
                return (
                  <button key={log._id} type="button" onClick={() => router.push("/user-dashboard/balance-history")}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-200 hover:bg-slate-50">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${isCredit ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"}`}>
                        {isCredit ? <Wallet size={13} /> : <ArrowUpRight size={13} />}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-slate-900">{label}</span>
                        <span className="mt-0.5 block truncate text-[11px] text-slate-500">{log.description || formatDate(log.createdAt)}</span>
                      </span>
                    </span>
                    {isGlobal ? (
                      <span
                        className={`shrink-0 text-right text-xs font-semibold tabular-nums ${isCredit ? "text-emerald-600" : "text-rose-600"}`}
                        title={`≈ ${formatUsd(Math.abs(Number(log.amount || 0)))} USD`}
                      >
                        {isCredit ? "+" : "-"} {formatAmount(usdToUsdt(Math.abs(Number(log.amount || 0)), usdtRate))} USDT
                      </span>
                    ) : (
                      <span className={`shrink-0 text-xs font-semibold tabular-nums ${isCredit ? "text-emerald-600" : "text-rose-600"}`}>
                        {isCredit ? "+" : "-"} ${formatMoney(Math.abs(Number(log.amount || 0)))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
