"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import useSSE from "@/app/Component/Hooks/useSSE";
import { useUserAlerts } from "./components/UserAlertProvider";
import { authJson } from "@/lib/authFetch";
import { formatDate } from "@/lib/dateFormat";
import {
  ArrowUpRight,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  EllipsisVertical,
  FilePlus,
  LifeBuoy,
  Megaphone,
  Wallet,
} from "lucide-react";

function SkeletonCard() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between animate-pulse">
      <div>
        <div className="flex items-center justify-between">
          <div className="h-3 w-24 bg-slate-200 rounded" />
          <div className="h-9 w-9 bg-slate-200 rounded-lg" />
        </div>
        <div className="h-8 w-28 bg-slate-200 rounded mt-4" />
      </div>
      <div className="h-4 w-20 bg-slate-200 rounded mt-4" />
    </div>
  );
}

function SkeletonTable({ rows = 3 }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm animate-pulse">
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
// it rolls over automatically at 5 AM, midday and 5 PM without a page reload.
function greetingForHour(hour) {
  if (hour >= 5 && hour < 12) return "Good Morning";
  if (hour >= 12 && hour < 17) return "Good Afternoon";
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
  return greetingForHour(now.getHours());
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
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full min-w-[520px]" role="img" aria-label="Top-up and ad spend overview">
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

function Panel({ title, action, children, className = "", bodyClassName = "p-4" }) {
  return (
    <section className={`overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}>
      <div className="flex min-h-[46px] items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {action}
      </div>
      <div className={bodyClassName}>{children}</div>
    </section>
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
  const { ticketUnread } = useUserAlerts();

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
      const res = await fetch(`/api/user/ad-accounts?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load ad accounts");
      return data.adAccounts || [];
    },
    enabled: Boolean(uid),
    refetchInterval: 60000,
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
  const isLoading = loading || (dashboardQuery.isLoading && depositsQuery.isLoading && adAccountsQuery.isLoading);
  const error = dashboardQuery.isError ? dashboardQuery.error.message : "";

  useSSE({
    uid,
    onEvent: (type) => {
      if (type === "balance") {
        queryClient.invalidateQueries({ queryKey: ["user", "dashboard", uid] });
      }
      if (type === "ad-account" || type === "sync" || type === "ad_account.updated" || type === "ad_account.created" || type === "ad_account.deleted") {
        queryClient.invalidateQueries({ queryKey: ["user", "ad-accounts", uid] });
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

  if (loading) return <div className="max-w-7xl mx-auto px-4 py-10 text-slate-600 font-medium">Loading dashboard...</div>;

  if (!user) {
    return (<div className="max-w-7xl mx-auto px-4 py-10 text-center"><h1 className="text-2xl font-bold text-slate-900">User Dashboard</h1><p className="mt-2 text-slate-600">Please login to view your dashboard.</p></div>);
  }

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-8">
        <div className="mb-8">
          <div className="h-3 w-24 bg-slate-200 rounded animate-pulse" />
          <div className="h-8 w-48 bg-slate-200 rounded mt-2 animate-pulse" />
          <div className="h-4 w-72 bg-slate-200 rounded mt-2 animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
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
    ...deposits.map((deposit) => ({
      _id: deposit._id,
      label: "Deposit",
      detail: `${deposit.transactionRef || (deposit.paymentMethod || "bank transfer").replace(/_/g, " ")} · ${formatDate(deposit.createdAt)}`,
      amount: Number(deposit.creditedUSD ?? deposit.amount ?? 0),
      createdAt: deposit.createdAt,
      href: "/user-dashboard/Payment-History",
    })),
    ...balanceLogs.filter((log) => log.type === "ad_account_topup").map((log) => ({
      _id: log._id,
      label: "Top-up",
      detail: `${log.description || "Ad account top-up"} · ${formatDate(log.createdAt)}`,
      amount: Math.abs(Number(log.amount || 0)),
      createdAt: log.createdAt,
      href: "/user-dashboard/balance-history",
    })),
  ]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 4);

  const quickActions = [
    { label: "Make Wallet Deposit", hint: "Add funds to your wallet", icon: Wallet, href: "/user-dashboard/deposits", tone: "bg-blue-50 text-blue-600" },
    { label: "Ad Account Topup", hint: "Add budget to an ad account", icon: Megaphone, href: "/user-dashboard/ad-account", tone: "bg-emerald-50 text-emerald-600" },
    { label: "Account Request", hint: "Request a new ad account", icon: FilePlus, href: "/user-dashboard/ad-account-request", tone: "bg-purple-50 text-purple-600" },
    { label: "Open Tickets", hint: "Conversations with our team", icon: LifeBuoy, href: "/user-dashboard/support-tickets", tone: "bg-amber-50 text-amber-600" },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 min-h-screen">
      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <h1 className="mt-0.5 text-3xl font-bold text-slate-900">
            Hello, {greeting} {dashboard.displayName || user.displayName || user.email?.split('@')[0] || 'Client'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">Manage your ad accounts, balance and requests efficiently.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {error && <div className="bg-red-50 text-red-600 px-4 py-2 rounded-lg border border-red-200 text-sm">{error}</div>}
          <button type="button" onClick={() => router.push("/user-dashboard/profile")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-colors duration-200 hover:border-secondary/50 hover:text-primary-700">
            Profile settings <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Wallet Balance</span>
              <span className="p-2 bg-blue-50 rounded-lg text-blue-600">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>
              </span>
            </div>
            <div className="text-3xl font-bold text-slate-900 mt-4">${formatMoney(dashboard.availableBalance)}</div>
          </div>
          <div className="mt-4 text-xs font-medium text-blue-600 bg-blue-50/50 py-1.5 px-3 rounded-md w-max">Available for top-up</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Accounts</span>
              <span className="p-2 bg-purple-50 rounded-lg text-purple-600">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 7v10c0 2.21 3.58 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.58 4 8 4s8-1.79 8-4M4 7c0-2.21 3.58-4 8-4s8 1.79 8 4m0 5c0 2.21-3.58 4-8 4s-8-1.79-8-4" /></svg>
              </span>
            </div>
            <div className="text-3xl font-bold text-slate-900 mt-4">{adAccounts.length} <span className="text-lg text-slate-400 font-normal">Accounts</span></div>
          </div>
          <div className="mt-4 text-xs font-medium text-purple-600 bg-purple-50/50 py-1.5 px-3 rounded-md w-max">{adAccounts.filter(a => a.status === "active").length} Active</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Remaining Balance</span>
              <span className="p-2 bg-emerald-50 rounded-lg text-emerald-600">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              </span>
            </div>
            <div className="text-3xl font-bold text-slate-900 mt-4">${formatMoney(totalBudget - totalSpent)}</div>
          </div>
          <div className="mt-4 text-xs font-medium text-emerald-600 bg-emerald-50/50 py-1.5 px-3 rounded-md w-max">Balance</div>
        </div>

        <div className="bg-white rounded-2xl border-2 border-amber-500/30 p-6 shadow-sm flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full -mr-5 -mt-5"></div>
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-600 uppercase tracking-wider">Conversion Rate</span>
              <span className="p-2 bg-amber-50 rounded-lg text-amber-600">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              </span>
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-4 whitespace-nowrap">{effectiveRate} BDT = 1 USD</div>
          </div>
          <div className="mt-4 text-xs font-semibold text-amber-700 bg-amber-50 py-1.5 px-3 rounded-md w-max">Exchange Rate</div>
        </div>
      </div>

      {dashboard.accountStatus === 'frozen' && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 flex items-center gap-3 text-sm text-red-700">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
          <div><span className="font-semibold">Account Frozen:</span> {dashboard.freezeReason || 'Contact support.'}</div>
        </div>
      )}

      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <Panel
            title="Spending (USD)"
            className="xl:col-span-2"
            action={
              <div className="flex flex-wrap items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
                {SPENDING_PERIODS.map((option) => (
                  <button key={option} type="button" onClick={() => setPeriod(option)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-all duration-200 ${
                      period === option ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                    }`}>
                    {option}
                  </button>
                ))}
              </div>
            }
          >
            <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-sky-500" />
                <span className="text-xs text-slate-500">Top up</span>
                <span className="text-sm font-semibold text-slate-900">${formatMoney(topUpTotal)}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                <span className="text-xs text-slate-500">Ad spend</span>
                <span className="text-sm font-semibold text-slate-900">${formatMoney(totalSpent)}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-slate-400" />
                <span className="text-xs text-slate-500">Avg</span>
                <span className="text-sm font-semibold text-slate-900">${formatMoney(averageTopUp)}</span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <SpendingChart series={spendingSeries} adSpend={totalSpent} average={averageTopUp} />
            </div>
          </Panel>

          <div className="flex flex-col gap-5">
            <Panel title="Needs attention">
              {attentionItems.length === 0 ? (
                <div className="flex min-h-[132px] flex-col items-center justify-center text-center">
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
                <div className="flex min-h-[56px] items-center gap-2.5 py-2">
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

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          <Panel
            title="Ad accounts"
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
          >
            {adAccounts.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-slate-500">No ad accounts yet.</p>
            ) : (
              adAccounts.slice(0, 4).map((account) => {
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
                    <span className="shrink-0 text-right">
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
            bodyClassName="px-2 py-1"
            action={<PanelLink onClick={() => router.push("/user-dashboard/balance-history")}>Statement</PanelLink>}
          >
            {activity.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-slate-500">No recent activity yet.</p>
            ) : (
              activity.map((item) => (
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
                  <span className="shrink-0 text-xs font-semibold text-emerald-600">${formatMoney(item.amount)}</span>
                </button>
              ))
            )}
          </Panel>

          <Panel title="Quick Actions" bodyClassName="p-3">
            <div className="space-y-1">
              {quickActions.map(({ label, hint, icon: Icon, href, tone }) => (
                <button key={label} type="button" onClick={() => router.push(href)}
                  className="group flex w-full items-center gap-3 rounded-lg border border-transparent px-2.5 py-2.5 text-left transition-all duration-200 hover:border-slate-200 hover:bg-slate-50 hover:shadow-sm">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-105 ${tone}`}>
                    <Icon size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-slate-900">{label}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">{hint}</span>
                  </span>
                  <ChevronRight size={15} className="shrink-0 text-slate-300 transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-primary" />
                </button>
              ))}
            </div>
          </Panel>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-slate-900">Recent Deposits</h3>
            <span onClick={() => router.push("/user-dashboard/deposits")} className="text-xs text-blue-600 font-medium cursor-pointer hover:underline">View All</span>
          </div>
          {deposits.length === 0 ? (
            <p className="text-sm text-slate-500 py-2">No deposits registered yet.</p>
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
                  {deposits.slice(0, 5).map((deposit) => (
                    <tr key={deposit._id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-2.5 pr-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(deposit.createdAt)}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold text-slate-900 whitespace-nowrap">${formatMoney(deposit.amount)}</td>
                      <td className="py-2.5 pr-3 text-xs text-slate-600 capitalize whitespace-nowrap">{(deposit.paymentMethod || "bank_transfer").replace(/_/g, " ")}</td>
                      <td className="py-2.5">{statusBadge(deposit.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
