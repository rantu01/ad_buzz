"use client";

import React from "react";
import { useEffect, useState, useCallback, useRef } from "react";
import { useAdmin } from "../components/AdminProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { ROLES, ROLE_LABELS, PERMISSIONS, hasPermission } from "@/lib/permissions";
import Pagination from "@/app/Component/Pagination";
import { formatDate, formatDateTime, formatTime, formatMonthYear, formatWeekdayDate } from "@/lib/dateFormat";
import { HighlightedName, HighlightedGroupNo } from "@/app/Component/UserIdentity";
import { ChevronLeft, ChevronRight, CalendarDays, CalendarRange, ChartColumn, Table, AlertCircle } from "lucide-react";
import CalendarMonthPicker from "@/app/Component/CalendarPicker/CalendarMonthPicker";
import CalendarDayPicker from "@/app/Component/CalendarPicker/CalendarDayPicker";
import { adminFetch } from "@/lib/adminFetch";

const ITEMS_PER_PAGE = 20;

// Role metrics for display — includes new "Support Executives" category
// Matches the grouping logic from Reports Overview (normalizeRole in dashboard-summary/route.js)
const ROLE_METRICS = [
  { key: "admin", label: "Topup By Admin", color: "#135B9A" },
  { key: "key_manager", label: "Topup By Key Manager", color: "#10B981" },
  { key: "accounts_manager", label: "Topup By Accounts Manager", color: "#3B82F6" },
  { key: "support_executive", label: "Topup By Support Executives", color: "#8B5CF6" },
];

function getUsername(email) {
  if (!email) return "";
  if (email.includes("@")) return email.split("@")[0];
  return email;
}

function formatMoney(val) {
  const n = Number(val || 0);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00";
}

function formatCompact(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0";
  if (Math.abs(n) >= 1000000) return `${(n / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${Math.round(n)}`;
}

function parsePerformer(desc) {
  const m = desc.match(/^(.+?)\s+\(([^)]+)\)\s+topped up/);
  return m ? { label: m[1], email: m[2] } : null;
}

const labelToRole = Object.fromEntries(
  Object.entries(ROLE_LABELS).map(([k, v]) => [v, k])
);

// normalizeRole mirrors the logic in dashboard-summary/route.js
// Groups all staff roles except key_manager and accounts_manager into "support_executive"
function normalizeRole(raw) {
  const r = String(raw || "").trim().toLowerCase();
  if (!r) return "unknown";
  if (["customer", "client", "user"].includes(r)) return "client";
  if (r === "admin") return "admin";
  if (["key_manager", "keymanager", "key-manager"].includes(r)) return "key_manager";
  if (
    ["accounts_manager", "account_manager", "accountsmanager", "accounts-manager", "account-manager"].includes(r)
  )
    return "accounts_manager";
  // All other staff roles (director, hr, approval_manager, support_executive, technical_manager, etc.)
  // are grouped under "Support Executives"
  if (
    [
      "director",
      "hr",
      "approval_manager",
      "support_executive",
      "technical_manager",
    ].includes(r)
  )
    return "support_executive";
  return "other";
}

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function startOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function addMonths(d, n) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

function fmtDay(d) {
  return formatWeekdayDate(d);
}

function fmtMonth(d) {
  return formatMonthYear(d.getFullYear(), d.getMonth() + 1);
}

function SummaryCard({ label, value, sub, icon, accentColor }) {
  return (
    <article className="rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 min-w-0 shrink-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] sm:text-[13px] lg:text-sm text-slate-500 truncate">{label}</p>
          <p className="text-base sm:text-xl lg:text-2xl font-bold text-slate-900 tabular-nums break-words mt-1">{value}</p>
          {sub ? <p className="text-[11px] sm:text-[13px] text-slate-400 mt-1 truncate">{sub}</p> : null}
        </div>
        {icon && (
          <div className="shrink-0 h-7 w-7 sm:h-9 sm:w-9 lg:h-10 lg:w-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${accentColor}15` }}>
            <icon size={16} className="text-slate-400" style={{ color: accentColor }} />
          </div>
        )}
      </div>
    </article>
  );
}

function StatCard({ label, value, sub, accentColor, loading = false, error = false }) {
  return (
    <article
      className="rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 min-w-0 shrink-0"
      aria-busy={loading}
    >
      <p className="text-[11px] sm:text-[13px] lg:text-sm text-slate-500 truncate">{label}</p>
      {loading ? (
        <div className="mt-2 h-6 w-2/3 rounded bg-slate-100 animate-pulse" aria-label="Loading statistic" />
      ) : (
        <p className={`text-base sm:text-xl lg:text-2xl font-bold tabular-nums break-words mt-1 ${error ? "text-slate-400" : "text-slate-900"}`} style={!error ? { color: accentColor } : undefined}>
          {error ? "—" : value}
        </p>
      )}
      {loading ? (
        <div className="mt-2 h-3 w-1/2 rounded bg-slate-100 animate-pulse" />
      ) : sub ? (
        <p className="text-[11px] sm:text-[13px] text-slate-400 mt-1 truncate">{error ? "Unavailable" : sub}</p>
      ) : null}
    </article>
  );
}

function InsightsListSkeleton() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm" aria-busy="true" aria-label="Loading selected-month transactions">
      <div className="md:hidden divide-y divide-slate-100">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="p-3.5 space-y-2.5 animate-pulse">
            <div className="flex justify-between gap-3">
              <div className="h-4 w-2/3 rounded bg-slate-200" />
              <div className="h-4 w-16 rounded bg-slate-200" />
            </div>
            <div className="h-3 w-1/2 rounded bg-slate-100" />
            <div className="h-3 w-full rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="hidden md:block divide-y divide-slate-100">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="flex items-center gap-4 px-4 py-4 animate-pulse">
            <div className="h-4 w-1/4 rounded bg-slate-200" />
            <div className="h-4 w-1/5 rounded bg-slate-100" />
            <div className="h-4 w-20 rounded bg-slate-200" />
            <div className="h-4 w-1/5 rounded bg-slate-100" />
            <div className="h-4 flex-1 rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

// Error boundary for debugging
function ErrorFallback({ error, resetErrorBoundary }) {
  console.error("TopUpInsightsPage error:", error);
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-red-200 bg-red-50 p-6 text-center shadow-sm">
        <AlertCircle size={48} className="mx-auto text-red-500" />
        <h2 className="mt-4 text-lg font-semibold text-red-900">Something went wrong</h2>
        <p className="mt-2 text-sm text-red-700">{error?.message || "Unknown error"}</p>
        <pre className="mt-4 text-xs text-left bg-red-100 p-3 rounded overflow-auto text-red-900">{error?.stack}</pre>
        <button
          onClick={resetErrorBoundary}
          className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          Try again
        </button>
      </div>
    </div>
  );
}

class ErrorBoundary extends React.Component {
  state = { hasError: false, error: null };
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return <ErrorFallback error={this.state.error} resetErrorBoundary={() => this.setState({ hasError: false, error: null })} />;
    }
    return this.props.children;
  }
}

function TopUpInsightsPageInner() {
  const { profile, access, loading: profileLoading } = useAdmin();
  const settings = useSettings();
  const accent = settings?.secondaryColor || "#F48E2B";

  const role = profile?.role;
  const canView = hasPermission(role, PERMISSIONS.VIEW_TOPUP_INSIGHTS, access?.permissions);
  const isAdmin = role === ROLES.ADMIN;

  const today = new Date();
  const todayStart = startOfDay(today);
  const currentMonthStart = startOfMonth(today);

  const [selectedDay, setSelectedDay] = useState(() => startOfDay(today));
  const [selectedMonth, setSelectedMonth] = useState(() => startOfMonth(today));
  const [monthRequestId, setMonthRequestId] = useState(0);
  const [tableView, setTableView] = useState("day");
  const [page, setPage] = useState(1);
  const [datePage, setDatePage] = useState(1);

  const [overall, setOverall] = useState({ total: 0, totalAmount: 0 });
  const [yearStats, setYearStats] = useState({ total: 0, totalAmount: 0 });
  const [monthlyData, setMonthlyData] = useState([]);
  const [monthlyLoading, setMonthlyLoading] = useState(true);
  const [dayItems, setDayItems] = useState([]);
  const [monthQuery, setMonthQuery] = useState(null);
  const [loading, setLoading] = useState(true);

  const inflightRef = useRef({});
  const monthKey = `${selectedMonth.getFullYear()}-${String(selectedMonth.getMonth() + 1).padStart(2, "0")}`;
  const monthRequestKey = `${monthKey}:${monthRequestId}`;
  const monthStatus = monthQuery?.key === monthRequestKey ? monthQuery.status : "loading";
  const monthLoading = monthStatus === "loading";
  const monthError = monthStatus === "error" ? monthQuery.error : "";
  const monthItems = monthStatus === "success" ? monthQuery.items : [];

  const fetchInsights = useCallback(async (params) => {
    const key = JSON.stringify(params);
    if (inflightRef.current[key]) return inflightRef.current[key];
    try {
      const qs = new URLSearchParams(params);
      const promise = adminFetch(`/api/admin/top-up-insights?${qs}`).then(async (res) => {
        const data = await res.json();
        return data.success ? data : { insights: [], total: 0, totalAmount: 0 };
      });
      inflightRef.current[key] = promise;
      return await promise;
    } catch {
      return { insights: [], total: 0, totalAmount: 0 };
    } finally {
      if (inflightRef.current[key]) {
        delete inflightRef.current[key];
      }
    }
  }, []);

  useEffect(() => {
    if (profileLoading) return;
    if (!canView) return;
    (async () => {
      try {
        const res = await adminFetch(`/api/admin/top-up-insights?uid=all&breakdown=monthly&months=12`);
        const data = await res.json();
        if (data.success) {
          setMonthlyData(data.monthly || []);
          setYearStats({ total: data.yearTotal || 0, totalAmount: data.yearAmount || 0 });
          setOverall({ total: data.lifetimeTotal || 0, totalAmount: data.lifetimeAmount || 0 });
        }
      } catch {
        // Keep defaults on failure; boxes still render.
      } finally {
        setMonthlyLoading(false);
        setLoading(false);
      }
    })();
  }, [profileLoading, canView]);

  useEffect(() => {
    if (profileLoading) return;
    if (!canView) return;
    const from = startOfDay(selectedDay);
    const to = addDays(from, 1);
    (async () => {
      const res = await fetchInsights({ uid: "all", from: from.toISOString(), to: to.toISOString() });
      setDayItems(res.insights || []);
    })();
  }, [profileLoading, canView, fetchInsights, selectedDay]);

  useEffect(() => {
    if (profileLoading) return;
    if (!canView) return;
    let active = true;
    const from = startOfMonth(selectedMonth);
    const to = addMonths(from, 1);
    (async () => {
      try {
        const params = new URLSearchParams({
          uid: "all",
          from: from.toISOString(),
          to: to.toISOString(),
        });
        const res = await adminFetch(`/api/admin/top-up-insights?${params}`);
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.message || "Failed to load selected-month insights.");
        }
        if (active) {
          setMonthQuery({
            key: monthRequestKey,
            status: "success",
            items: Array.isArray(data.insights) ? data.insights : [],
          });
        }
      } catch (error) {
        if (active) {
          setMonthQuery({
            key: monthRequestKey,
            status: "error",
            error: error.message || "Failed to load selected-month insights.",
            items: [],
          });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [profileLoading, canView, selectedMonth, monthRequestKey]);

  if (profileLoading || loading) {
    if (!profileLoading && !canView) {
      return (
        <div className="flex min-h-[50vh] items-center justify-center">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <p className="text-sm text-slate-500">Your role does not have permission to access this page.</p>
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-6 sm:space-y-8">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <article key={i} className="rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 animate-pulse">
              <p className="text-[11px] sm:text-[13px] text-slate-400 h-3 w-3/4" />
              <p className="text-base sm:text-xl lg:text-2xl font-bold text-slate-200 h-8 w-1/2 mt-2" />
            </article>
          ))}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 animate-pulse">
          <div className="h-5 w-1/4 bg-slate-200 rounded mb-4" />
          <div className="flex items-end gap-2 sm:gap-3 h-52 sm:h-64 lg:h-72">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="flex-1 h-full flex items-end">
                <div className="w-full rounded-t-md bg-slate-100 animate-pulse" style={{ height: `${25 + ((i * 37) % 60)}%` }} />
              </div>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <article key={i} className="rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 animate-pulse">
              <p className="text-[11px] sm:text-[13px] text-slate-400 h-3 w-3/4" />
              <p className="text-base sm:text-xl lg:text-2xl font-bold text-slate-200 h-8 w-1/2 mt-2" />
            </article>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <article key={i} className="rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 animate-pulse">
              <p className="text-[11px] sm:text-[13px] text-slate-400 h-3 w-3/4" />
              <p className="text-base sm:text-xl lg:text-2xl font-bold text-slate-200 h-8 w-1/2 mt-2" />
            </article>
          ))}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 animate-pulse">
          <div className="h-5 w-1/4 bg-slate-200 rounded mb-4" />
          <div className="h-8 w-full bg-slate-100 rounded" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 animate-pulse">
          <div className="h-5 w-1/4 bg-slate-200 rounded mb-4" />
          <div className="h-8 w-full bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="text-sm text-slate-500">Your role does not have permission to access this page.</p>
        </div>
      </div>
    );
  }

  function computeStats(items) {
    const byRole = {};
    for (const item of items) {
      let roleKey = item.performedByRole;
      if (!roleKey) {
        const parsed = parsePerformer(item.description);
        roleKey = parsed ? (labelToRole[parsed.label] || "unknown") : "unknown";
      }
      // Normalize to our display categories
      roleKey = normalizeRole(roleKey);
      if (!byRole[roleKey]) byRole[roleKey] = { count: 0, amount: 0 };
      byRole[roleKey].count += 1;
      byRole[roleKey].amount += Number(item.amount || 0);
    }
    return byRole;
  }

  const dayStart = startOfDay(selectedDay);
  const dayAmount = dayItems.reduce((s, i) => s + Number(i.amount || 0), 0);
  const dayStats = computeStats(dayItems);
  const canNextDay = dayStart.getTime() < todayStart.getTime();

  const monthStart = startOfMonth(selectedMonth);
  const monthAmount = monthItems.reduce((s, i) => s + Number(i.amount || 0), 0);
  const monthStats = computeStats(monthItems);
  const canNextMonth = monthStart.getTime() < currentMonthStart.getTime();

  const itemsByDayOfMonth = {};
  for (const item of monthItems) {
    const d = new Date(item.createdAt);
    const day = d.getDate();
    if (!itemsByDayOfMonth[day]) itemsByDayOfMonth[day] = [];
    itemsByDayOfMonth[day].push(item);
  }
  const daysInSelectedMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const dateRows = [];
  for (let day = 1; day <= daysInSelectedMonth; day++) {
    const bucket = itemsByDayOfMonth[day] || [];
    const stats = computeStats(bucket);
    dateRows.push({
      day,
      date: new Date(monthStart.getFullYear(), monthStart.getMonth(), day),
      count: bucket.length,
      amount: bucket.reduce((s, i) => s + Number(i.amount || 0), 0),
      admin: stats.admin?.amount || 0,
      keyManager: stats.key_manager?.amount || 0,
      accountsManager: stats.accounts_manager?.amount || 0,
      supportExecutive: stats.support_executive?.amount || 0,
    });
  }

  const currentYear = today.getFullYear();
  const maxMonthlyAmount = Math.max(1, ...monthlyData.map((m) => Number(m.totalAmount || 0)));

  const entryDays = dateRows.filter((r) => r.count > 0).length;
  const avgDailySell = entryDays > 1 ? monthAmount / (entryDays - 1) : null;

  const dateTotalPages = Math.max(1, Math.ceil(dateRows.length / ITEMS_PER_PAGE));
  const safeDatePage = Math.min(Math.max(1, datePage), dateTotalPages);
  const paginatedDateRows = dateRows.slice((safeDatePage - 1) * ITEMS_PER_PAGE, safeDatePage * ITEMS_PER_PAGE);

  const tableItems = tableView === "day" ? dayItems : monthItems;
  const groupedByUser = {};
  for (const item of tableItems) {
    const key = item.accountUid || "unknown";
    if (!groupedByUser[key]) groupedByUser[key] = [];
    groupedByUser[key].push(item);
  }

  const totalPages = Math.max(1, Math.ceil(tableItems.length / ITEMS_PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedItems = tableItems.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  const formatDayHeader = (date) => {
    const dayStr = fmtDay(date);
    return dayStr.split(",").slice(1).join(",").trim();
  };

  const formatMonthHeader = (date) => fmtMonth(date);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900">Top-Up Insights</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {isAdmin ? "All top-up transactions across all ad accounts" : "Top-up history for your assigned users' ad accounts"}
          </p>
        </div>
      </div>

      {/* Lifetime / Year KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <SummaryCard
          label="Lifetime Total Transactions"
          value={overall.total.toLocaleString()}
          icon={Table}
          accentColor={accent}
        />
        <SummaryCard
          label="Lifetime Total Topup (USD)"
          value={`$${formatMoney(overall.totalAmount)}`}
          icon={ChartColumn}
          accentColor={accent}
        />
        <SummaryCard
          label="This Year Total Transactions"
          value={yearStats.total.toLocaleString()}
          sub={`${currentYear}`}
          icon={CalendarDays}
          accentColor={accent}
        />
        <SummaryCard
          label="This Year Total Topup (USD)"
          value={`$${formatMoney(yearStats.totalAmount)}`}
          sub={`${currentYear}`}
          icon={CalendarRange}
          accentColor={accent}
        />
      </div>

      {/* Monthly Chart */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
              <ChartColumn size={18} className="text-slate-400" />
              Monthly Top-Up Insights
            </h2>
            <span className="text-xs font-semibold text-white rounded-full px-3 py-1 shrink-0" style={{ backgroundColor: accent }}>Rolling last 12 months</span>
          </div>
          <p className="text-xs text-slate-400 mb-5">Top-up amount (USD) per month — hover a bar for transactions &amp; amount.</p>
          {monthlyLoading ? (
            <div className="flex items-end gap-2 sm:gap-3 h-52 sm:h-64 lg:h-72" aria-label="Loading monthly chart">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="flex-1 h-full flex items-end">
                  <div className="w-full rounded-t-md bg-slate-100 animate-pulse" style={{ height: `${25 + ((i * 37) % 60)}%` }} />
                </div>
              ))}
            </div>
          ) : monthlyData.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-16">No top-up data found for the last 12 months.</p>
          ) : (
            <div>
              <div className="flex items-end gap-2 sm:gap-3 h-52 sm:h-64 lg:h-72">
                {monthlyData.map((m, idx) => {
                  const pct = Math.max(0, Math.min(100, (Number(m.totalAmount || 0) / maxMonthlyAmount) * 100));
                  const hasValue = Number(m.totalAmount || 0) > 0;
                  const tipAlign = idx <= 1 ? "left-0" : idx >= monthlyData.length - 2 ? "right-0" : "left-1/2 -translate-x-1/2";
                  return (
                    <div key={m.key} className="relative flex-1 h-full flex flex-col items-center justify-end group">
                      <div className={`absolute bottom-full mb-2 hidden group-hover:block z-10 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-2 text-left shadow-lg ${tipAlign}`}>
                        <p className="text-xs font-semibold text-white">{formatMonthYear(m.year, m.month)}</p>
                        <p className="text-xs text-slate-300 mt-0.5">Total Transactions: <span className="font-semibold text-white">{Number(m.total || 0).toLocaleString()}</span></p>
                        <p className="text-xs text-slate-300">Total Amount: <span className="font-semibold text-white">${formatMoney(m.totalAmount)}</span></p>
                      </div>
                      <div
                        className={`w-full rounded-t-md cursor-pointer transition hover:brightness-90 ${hasValue ? "" : "bg-slate-100"}`}
                        style={hasValue ? { backgroundColor: accent, height: `${Math.max(pct, 3)}%` } : { height: "4px" }}
                        title={`${formatMonthYear(m.year, m.month)}: ${Number(m.total || 0)} transactions, $${formatMoney(m.totalAmount)}`}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-2 sm:gap-3 mt-2">
                {monthlyData.map((m) => (
                  <div key={m.key} className="flex-1 text-center min-w-0">
                    <p className="text-[10px] sm:text-xs font-medium text-slate-500 truncate">{String(m.month).padStart(2, "0")}</p>
                    <p className="text-[10px] text-slate-300">{String(m.year).slice(2)}</p>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-4 mt-4 pt-3 border-t border-slate-100">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: accent }} /> Top-up amount (USD)
                </span>
                <span className="text-xs font-medium text-slate-600">Peak: ${formatMoney(maxMonthlyAmount)}</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ============================================================
         1. Month-wise Topup Insights (with calendar month picker)
         ============================================================ */}
      <section className="space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
            <CalendarRange size={18} className="text-slate-400" /> Month-wise Topup Insights
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            <CalendarMonthPicker
              value={selectedMonth}
              onChange={(d) => {
                setSelectedMonth(d);
                setMonthRequestId((id) => id + 1);
                setPage(1);
                setDatePage(1);
              }}
              maxDate={currentMonthStart}
              label="Select month"
              className="w-auto"
            />
          </div>
        </div>
        {monthError && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span>Couldn’t load top-up data for {fmtMonth(selectedMonth)}.</span>
            <button
              type="button"
              onClick={() => setMonthRequestId((id) => id + 1)}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
            >
              Try again
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4">
          <StatCard label="Total Transactions" value={monthItems.length.toLocaleString()} accentColor={accent} loading={monthLoading} error={Boolean(monthError)} />
          <StatCard label="Total Amount (USD)" value={`$${formatMoney(monthAmount)}`} accentColor={accent} loading={monthLoading} error={Boolean(monthError)} />
          
          {/* Average Daily Sell moved to 3rd position */}
          <StatCard
            label="Average Daily Sell"
            value={avgDailySell === null ? "—" : `$${formatMoney(avgDailySell)}`}
            sub={entryDays > 1 ? `${entryDays} active days` : entryDays === 1 ? "1 active day — needs 2+" : "No active days"}
            accentColor="#F48E2B"
            loading={monthLoading}
            error={Boolean(monthError)}
          />

          {/* Role breakdown cards */}
          {ROLE_METRICS.map((m) => (
            <StatCard
              key={m.key}
              label={m.label}
              value={`$${formatMoney(monthStats[m.key]?.amount || 0)}`}
              sub={`${monthStats[m.key]?.count || 0} transactions`}
              accentColor={m.color}
              loading={monthLoading}
              error={Boolean(monthError)}
            />
          ))}
        </div>
      </section>

      {/* ============================================================
         2. Date-wise Transaction Summary (for selected month)
         ============================================================ */}
      <section className="space-y-3 sm:space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2 mb-1">
            <Table size={18} className="text-slate-400" /> Date-wise Transaction Summary
          </h2>
          <p className="text-xs text-slate-400">Day-by-day breakdown for {fmtMonth(selectedMonth)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          {/* Mobile Card View (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {monthLoading ? (
              Array.from({ length: 5 }).map((_, index) => (
                <article key={index} className="p-3.5 space-y-2.5 animate-pulse" aria-hidden="true">
                  <div className="flex justify-between gap-3">
                    <div className="h-4 w-1/2 rounded bg-slate-200" />
                    <div className="h-4 w-20 rounded bg-slate-200" />
                  </div>
                  <div className="h-3 w-1/3 rounded bg-slate-100" />
                  <div className="h-10 rounded-lg bg-slate-100" />
                </article>
              ))
            ) : monthError ? (
              <div className="p-4 text-center text-sm text-red-600">Date summary unavailable.</div>
            ) : paginatedDateRows.length === 0 ? (
              <div className="p-4 text-center text-sm text-slate-400">No data for this month</div>
            ) : (
              paginatedDateRows.map((row) => (
                <article key={row.day} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 truncate">{formatDate(row.date)}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{row.date.toLocaleDateString(undefined, { weekday: "long" })}</div>
                    </div>
                    <div className="text-right shrink-0 min-w-[80px]">
                      <div className="text-[13px] font-semibold text-emerald-600 tabular-nums">${formatMoney(row.amount)}</div>
                      <div className="text-[11px] text-slate-400">{row.count.toLocaleString()} txns</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Admin</span>
                      <span className="font-semibold text-slate-900 tabular-nums">${formatMoney(row.admin)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Key Manager</span>
                      <span className="font-medium text-slate-700 tabular-nums">${formatMoney(row.keyManager)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Acc. Manager</span>
                      <span className="font-medium text-slate-700 tabular-nums">${formatMoney(row.accountsManager)}</span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Support Exec.</span>
                      <span className="font-medium text-slate-700 tabular-nums">${formatMoney(row.supportExecutive)}</span>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>

          {/* Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[1000px] text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Date</th>
                  <th className="text-right px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Total Transactions</th>
                  <th className="text-right px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Topup Amount</th>
                  <th className="text-right px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Topup By Admin</th>
                  <th className="text-right px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Topup By Key Manager</th>
                  <th className="text-right px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Topup By Account Manager</th>
                  <th className="text-right px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Topup By Support Executives</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthLoading ? (
                  Array.from({ length: 5 }).map((_, index) => (
                    <tr key={index} aria-hidden="true" className="animate-pulse">
                      {Array.from({ length: 7 }).map((__, cellIndex) => (
                        <td key={cellIndex} className="px-3 sm:px-4 py-3">
                          <div className="ml-auto h-4 w-20 rounded bg-slate-100" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : monthError ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-red-600">Date summary unavailable.</td>
                  </tr>
                ) : paginatedDateRows.map((row) => (
                  <tr key={row.day} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-3 sm:px-4 py-2.5 sm:py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-800">{formatDate(row.date)}</div>
                      <div className="text-xs text-slate-400">{row.date.toLocaleDateString(undefined, { weekday: "long" })}</div>
                    </td>
                    <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-slate-700 tabular-nums">{row.count.toLocaleString()}</td>
                    <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-emerald-600 font-medium tabular-nums whitespace-nowrap">${formatMoney(row.amount)}</td>
                    <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-slate-700 tabular-nums whitespace-nowrap">${formatMoney(row.admin)}</td>
                    <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-slate-700 tabular-nums whitespace-nowrap">${formatMoney(row.keyManager)}</td>
                    <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-slate-700 tabular-nums whitespace-nowrap">${formatMoney(row.accountsManager)}</td>
                    <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-slate-700 tabular-nums whitespace-nowrap">${formatMoney(row.supportExecutive)}</td>
                  </tr>
                ))}
              </tbody>
              {!monthLoading && !monthError && <tfoot>
                <tr className="bg-slate-50 border-t border-slate-200 font-semibold">
                  <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-slate-800 whitespace-nowrap">Total ({fmtMonth(selectedMonth)})</td>
                  <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-slate-800 tabular-nums">{monthItems.length.toLocaleString()}</td>
                  <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-emerald-600 tabular-nums whitespace-nowrap">${formatMoney(monthAmount)}</td>
                  <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-slate-800 tabular-nums whitespace-nowrap">${formatMoney(monthStats.admin?.amount || 0)}</td>
                  <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-slate-800 tabular-nums whitespace-nowrap">${formatMoney(monthStats.key_manager?.amount || 0)}</td>
                  <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-slate-800 tabular-nums whitespace-nowrap">${formatMoney(monthStats.accounts_manager?.amount || 0)}</td>
                  <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-slate-800 tabular-nums whitespace-nowrap">${formatMoney(monthStats.support_executive?.amount || 0)}</td>
                </tr>
              </tfoot>}
            </table>
          </div>
        </div>
        <Pagination page={safeDatePage} totalPages={dateTotalPages} onPageChange={setDatePage} />
      </section>

      {/* ============================================================
         3. Day-wise Topup Insights (with calendar day picker)
         ============================================================ */}
      <section className="space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2">
            <CalendarDays size={18} className="text-slate-400" /> Day-wise Topup Insights
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            <CalendarDayPicker
              value={selectedDay}
              onChange={(d) => { setSelectedDay(d); setPage(1); }}
              maxDate={todayStart}
              label="Select date"
              className="w-auto"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4">
          <StatCard label="Total Transactions" value={dayItems.length.toLocaleString()} accentColor={accent} />
          <StatCard label="Total Amount (USD)" value={`$${formatMoney(dayAmount)}`} accentColor={accent} />
          {ROLE_METRICS.map((m) => (
            <StatCard
              key={m.key}
              label={m.label}
              value={`$${formatMoney(dayStats[m.key]?.amount || 0)}`}
              sub={`${dayStats[m.key]?.count || 0} transactions`}
              accentColor={m.color}
            />
          ))}
        </div>
      </section>

      {/* ============================================================
         4. Transaction Summary (with records below)
         ============================================================ */}
      <section className="space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-800">Transaction Summary</h2>
          <div className="flex items-center gap-2 bg-slate-100 rounded-lg p-1 shrink-0">
            <button
              onClick={() => { setTableView("day"); setPage(1); }}
              className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition ${tableView === "day" ? "bg-white shadow-sm text-slate-800" : "text-slate-500 hover:text-slate-700"}`}
            >
              Day {formatDayHeader(selectedDay)}
            </button>
            <button
              onClick={() => { setTableView("month"); setPage(1); }}
              className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition ${tableView === "month" ? "bg-white shadow-sm text-slate-800" : "text-slate-500 hover:text-slate-700"}`}
            >
              Month {formatMonthHeader(selectedMonth)}
            </button>
          </div>
        </div>

        {tableView === "month" && monthLoading ? (
          <InsightsListSkeleton />
        ) : tableView === "month" && monthError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
            Transaction details for {fmtMonth(selectedMonth)} are unavailable.
            <button
              type="button"
              onClick={() => setMonthRequestId((id) => id + 1)}
              className="ml-2 font-semibold underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        ) : isAdmin ? (
          <>
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
              {/* Mobile Card View (< md) */}
              <div className="md:hidden divide-y divide-slate-100">
                {paginatedItems.length === 0 ? (
                  <div className="p-4 text-center text-sm text-slate-400">No top-up data found.</div>
                ) : (
                  paginatedItems.map((item) => (
                    <article key={item._id} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 truncate">{item.adAccountName || "—"}</div>
                          <div className="text-xs text-slate-400 font-mono mt-0.5">ID: {(item.adAccountId || "").replace(/^act_/, "")}</div>
                        </div>
                        <div className="text-right shrink-0 min-w-[80px]">
                          <div className="text-[13px] font-semibold text-emerald-600 tabular-nums">${formatMoney(item.amount)}</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span className="whitespace-nowrap">{formatDate(item.createdAt)}</span>
                        <span className="text-slate-300 whitespace-nowrap">{formatTime(item.createdAt)}</span>
                        <HighlightedName name={getUsername(parsePerformer(item.description)?.email || item.performedBy) || "Unknown"} className="text-[11px] leading-4 font-mono" />
                      </div>
                      <div className="text-xs text-slate-500 line-clamp-2">{item.description}</div>
                    </article>
                  ))
                )}
              </div>

              {/* Desktop Table View (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[900px] text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="text-left px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700">Ad Account Name & ID</th>
                      <th className="text-left px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Date & Time</th>
                      <th className="text-right px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Amount</th>
                      <th className="text-left px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Performed By</th>
                      <th className="text-left px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap min-w-[180px] max-w-[280px]">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedItems.map((item) => (
                      <tr key={item._id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3">
                          <div className="font-medium text-slate-800">{item.adAccountName || "—"}</div>
                          <div className="text-xs text-slate-400 font-mono">ID: {(item.adAccountId || "").replace(/^act_/, "")}</div>
                        </td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-xs text-slate-500 align-top whitespace-nowrap">
                          <div>{formatDate(item.createdAt)}</div>
                          <div className="text-slate-300">{formatTime(item.createdAt)}</div>
                        </td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-emerald-600 font-medium align-top whitespace-nowrap">${formatMoney(item.amount)}</td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-xs text-slate-600 align-top whitespace-nowrap"><HighlightedName name={getUsername(parsePerformer(item.description)?.email || item.performedBy) || "Unknown"} className="text-[11px] leading-4 font-mono" /></td>
                        <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-xs text-slate-500 align-top min-w-[180px] max-w-[280px] whitespace-normal break-words">{item.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
          </>
        ) : (
          <div className="space-y-4">
            {Object.keys(groupedByUser).length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
                No top-up data found for your assigned users.
              </div>
            ) : Object.entries(groupedByUser).map(([userKey, items]) => (
              <div key={userKey} className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="px-3 sm:px-4 py-3 bg-slate-50 border-b border-slate-200">
                  <span className="text-sm font-semibold text-slate-700 inline-flex items-center gap-1.5">User: <HighlightedName name={getUsername(items[0]?.userEmail) || userKey} className="text-xs leading-5" /></span>
                </div>
                {/* Mobile Card View (< md) */}
                <div className="md:hidden divide-y divide-slate-100">
                  {items.map((item) => (
                    <article key={item._id} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs text-slate-500 whitespace-nowrap">{formatDateTime(item.createdAt)}</div>
                        </div>
                        <div className="text-right shrink-0 min-w-[80px]">
                          <div className="text-[13px] font-semibold text-emerald-600 tabular-nums">${formatMoney(item.amount)}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-blue-50 text-blue-700 shrink-0">Ad Account Topup</span>
                      </div>
                      <div className="text-xs text-slate-500 line-clamp-2">{item.description}</div>
                    </article>
                  ))}
                </div>
                {/* Desktop Table View (md+) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full min-w-[700px] text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="text-left px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Date</th>
                        <th className="text-left px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Type</th>
                        <th className="text-right px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 whitespace-nowrap">Amount</th>
                        <th className="text-left px-3 sm:px-4 py-2.5 sm:py-3 font-semibold text-slate-700 min-w-[180px] max-w-[280px]">Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((item) => (
                        <tr key={item._id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-xs text-slate-500 whitespace-nowrap">{formatDateTime(item.createdAt)}</td>
                          <td className="px-3 sm:px-4 py-2.5 sm:py-3">
                            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-blue-50 text-blue-700">Ad Account Topup</span>
                          </td>
                          <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-emerald-600 font-medium whitespace-nowrap">${formatMoney(item.amount)}</td>
                          <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-xs text-slate-500 min-w-[180px] max-w-[280px] whitespace-normal break-words">{item.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function TopUpInsightsPage() {
  return (
    <ErrorBoundary>
      <TopUpInsightsPageInner />
    </ErrorBoundary>
  );
}