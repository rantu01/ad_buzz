"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAdmin } from "./components/AdminProvider";
import { adminFetch } from "@/lib/adminFetch";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { hasPermission, hasSectionPermission } from "@/lib/permissions";
import { formatMonthYear, formatTime } from "@/lib/dateFormat";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  ArrowUpCircle,
  Ban,
  Banknote,
  Briefcase,
  CalendarMinus,
  CalendarRange,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CreditCard,
  Inbox,
  KeyRound,
  LifeBuoy,
  Megaphone,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Trophy,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";

const TOP_ACCOUNTS_PAGE_SIZE = 10;

function formatMoney(val) {
  const n = Number(val || 0);
  return Number.isFinite(n)
    ? n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00";
}

function formatCompactMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "$0";
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (Math.abs(n) >= 1_000) return `$${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return `$${Math.round(n)}`;
}

function formatInt(val) {
  return Number(val || 0).toLocaleString();
}

function formatPct(val) {
  const n = Number(val || 0);
  return Number.isFinite(n) ? `${n.toFixed(2)}%` : "0.00%";
}

function monthLabel(year, month) {
  return formatMonthYear(year, month);
}

function SectionHeading({ title, description, badge }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 sm:mb-3.5">
      <div className="min-w-0">
        <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900">{title}</h2>
        {description ? <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">{description}</p> : null}
      </div>
      {badge ? (
        <span className="inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600 shadow-xs">
          {badge}
        </span>
      ) : null}
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  sub,
  accent = "#F48E2B",
  featured = false,
  trend = null,
  className = "",
}) {
  return (
    <div
      className={`group relative overflow-hidden bg-white rounded-xl sm:rounded-2xl border p-3 sm:p-4 lg:p-5 shadow-sm transition-all duration-200 hover:shadow-md flex flex-col justify-between ${
        featured ? "border-[#E5DED6] hover:border-slate-300" : "border-slate-200/90 hover:border-slate-300"
      } ${className}`}
    >
      {featured ? (
        <div
          className="absolute inset-x-0 top-0 h-1"
          style={{ backgroundColor: accent }}
          aria-hidden="true"
        />
      ) : null}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start sm:items-center gap-2 sm:gap-3 min-w-0">
          <span
            className="flex h-7 w-7 sm:h-9 sm:w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl transition-transform duration-200 group-hover:scale-105"
            style={{ backgroundColor: `${accent}15`, color: accent }}
          >
            <Icon className="h-3.5 w-3.5 sm:h-[18px] sm:w-[18px]" />
          </span>
          <p className="text-[11px] sm:text-[13px] lg:text-sm font-medium text-slate-600 leading-tight">
            {label}
          </p>
        </div>
        {trend !== null ? (
          <span
            className={`inline-flex shrink-0 items-center gap-0.5 sm:gap-1 rounded-full px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold tabular-nums ${
              trend >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
            }`}
            title="Change compared to last month"
          >
            {trend >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
            {trend >= 0 ? "+" : ""}
            {trend.toFixed(1)}%
          </span>
        ) : null}
      </div>
      <div className="mt-2 sm:mt-3">
        <p className="text-base sm:text-xl lg:text-2xl font-bold tracking-tight text-slate-900 tabular-nums break-words">
          {value}
        </p>
        {sub ? <p className="text-[10px] sm:text-xs text-slate-500 mt-0.5 sm:mt-1 truncate">{sub}</p> : null}
      </div>
    </div>
  );
}

function RoleBreakdownCard({ icon: Icon, label, value, pct, accent }) {
  const safePct = Math.min(100, Math.max(0, Number(pct || 0)));
  return (
    <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200/90 p-3 sm:p-4 lg:p-5 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md flex flex-col justify-between">
      <div className="flex items-start justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg"
            style={{ backgroundColor: `${accent}15`, color: accent }}
          >
            <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </span>
          <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-tight line-clamp-2">
            {label}
          </p>
        </div>
        <span
          className="shrink-0 rounded-full px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold tabular-nums"
          style={{ backgroundColor: `${accent}14`, color: accent }}
        >
          {formatPct(safePct)}
        </span>
      </div>
      <p className="mt-2 sm:mt-3 text-base sm:text-lg lg:text-xl font-bold tracking-tight text-slate-900 tabular-nums break-words">
        {value}
      </p>
      <div className="mt-2 sm:mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${safePct > 0 ? Math.max(safePct, 2) : 0}%`, backgroundColor: accent }}
        />
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 sm:space-y-8" aria-label="Loading dashboard overview">
      <div>
        <div className="h-4 w-40 bg-slate-200 rounded mb-3 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 sm:p-4 lg:p-5 animate-pulse">
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="h-7 w-7 sm:h-9 sm:w-9 rounded-lg sm:rounded-xl bg-slate-200 shrink-0" />
                <div className="h-3.5 w-20 sm:w-28 bg-slate-200 rounded" />
              </div>
              <div className="h-6 sm:h-7 w-20 sm:w-24 bg-slate-200 rounded mt-3" />
              <div className="h-2.5 w-24 sm:w-32 bg-slate-100 rounded mt-2" />
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="h-4 w-44 bg-slate-200 rounded mb-3 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className={`bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 sm:p-4 lg:p-5 animate-pulse ${
                i === 0 ? "col-span-2 md:col-span-1" : ""
              }`}
            >
              <div className="h-3.5 w-28 sm:w-36 bg-slate-200 rounded" />
              <div className="h-6 sm:h-8 w-24 sm:w-28 bg-slate-200 rounded mt-3" />
              <div className="h-2.5 w-28 bg-slate-100 rounded mt-2" />
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-4 sm:p-6 animate-pulse">
        <div className="h-5 w-40 bg-slate-200 rounded mb-2" />
        <div className="h-3 w-56 bg-slate-100 rounded mb-6" />
        <div className="flex items-end gap-2 sm:gap-3 h-52 sm:h-64">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="flex-1 h-full flex items-end">
              <div
                className="w-full rounded-t-md bg-slate-100"
                style={{ height: `${25 + ((i * 37) % 60)}%` }}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 auto-rows-fr gap-4 sm:gap-6">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-4 sm:p-5 animate-pulse space-y-3">
            <div className="h-5 w-44 bg-slate-200 rounded" />
            <div className="h-3 w-56 bg-slate-100 rounded mb-4" />
            {Array.from({ length: 6 }).map((__, r) => (
              <div key={r} className="flex items-center justify-between py-1.5">
                <div className="h-4 w-40 bg-slate-200 rounded" />
                <div className="h-4 w-20 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function TopUpChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2.5 text-left shadow-xl">
      <p className="text-xs font-semibold text-white">{item.fullLabel}</p>
      <div className="mt-1.5 space-y-0.5 text-xs text-slate-300">
        <p className="flex items-center justify-between gap-4">
          <span>Transactions:</span>
          <span className="font-semibold text-white tabular-nums">{formatInt(item.total)}</span>
        </p>
        <p className="flex items-center justify-between gap-4">
          <span>Total Amount:</span>
          <span className="font-semibold text-white tabular-nums">${formatMoney(item.totalAmount)}</span>
        </p>
      </div>
    </div>
  );
}

function RankBadge({ rank }) {
  if (rank === 1) {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800 tabular-nums">
        1
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700 tabular-nums">
        2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-xs font-bold text-orange-800 tabular-nums">
        3
      </span>
    );
  }
  return <span className="inline-block w-6 text-center text-xs font-medium text-slate-400 tabular-nums">{rank}</span>;
}

function TopAccountsTable({ title, subtitle, rows, loading, icon: Icon, accent = "#F48E2B" }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const indexedRows = useMemo(
    () => (rows || []).map((row, idx) => ({ ...row, rank: idx + 1 })),
    [rows]
  );

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return indexedRows;
    return indexedRows.filter(
      (row) =>
        String(row.name || "").toLowerCase().includes(q) ||
        String(row.identifier || "").toLowerCase().includes(q)
    );
  }, [indexedRows, query]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / TOP_ACCOUNTS_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * TOP_ACCOUNTS_PAGE_SIZE;
  const pageRows = filteredRows.slice(startIdx, startIdx + TOP_ACCOUNTS_PAGE_SIZE);

  const handleQueryChange = (value) => {
    setQuery(value);
    setPage(1);
  };

  return (
    <section className="h-full bg-white rounded-xl sm:rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col">
      {/* Uniform Card Header */}
      <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:min-h-[84px]">
        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
          <span
            className="mt-0.5 flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg sm:rounded-xl"
            style={{ backgroundColor: `${accent}15`, color: accent }}
          >
            <Icon className="h-4 w-4 sm:h-[17px] sm:w-[17px]" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-semibold text-slate-900 leading-snug">{title}</h3>
              {!loading && rows.length > 0 ? (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-slate-600 tabular-nums">
                  {rows.length} accounts
                </span>
              ) : null}
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
        </div>

        {!loading && rows.length > 0 ? (
          <div className="relative w-full sm:w-48 shrink-0">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Filter name or ID..."
              aria-label={`Filter ${title}`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 transition focus:bg-white focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
            {query ? (
              <button
                type="button"
                onClick={() => handleQueryChange("")}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <X size={13} />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Flexible Body (stretches identically in both cards) */}
      <div className="flex-1 flex flex-col min-h-0">
        {loading ? (
          <div className="p-4 sm:p-5 space-y-3 animate-pulse flex-1" aria-label={`Loading ${title}`}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3 py-1">
                <div className="h-4 w-40 bg-slate-200 rounded" />
                <div className="h-4 w-20 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 px-4 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-50 text-slate-400">
              <Inbox size={18} />
            </span>
            <p className="mt-3 text-sm font-medium text-slate-700">No top-up data found</p>
            <p className="mt-1 text-xs text-slate-400">Accounts will appear here once top-ups are recorded.</p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-12 px-4 text-center">
            <p className="text-sm font-medium text-slate-700">No matching accounts</p>
            <p className="mt-1 text-xs text-slate-400">Try a different account name or Meta ID.</p>
            <button
              type="button"
              onClick={() => handleQueryChange("")}
              className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Clear filter
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50/95 border-b border-slate-200">
                <tr>
                  <th className="text-left px-3 sm:px-4 py-2.5 sm:py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap w-10 sm:w-12">
                    #
                  </th>
                  <th className="text-left px-3 sm:px-4 py-2.5 sm:py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Ad Account Name &amp; ID
                  </th>
                  <th className="text-right px-2.5 sm:px-4 py-2.5 sm:py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                    Txns
                  </th>
                  <th className="text-right px-3 sm:px-4 py-2.5 sm:py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                    Total Top-Up
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((row) => (
                  <tr key={row.accountId || row.rank} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3 sm:px-4 py-2.5 sm:py-3 w-10 sm:w-12">
                      <RankBadge rank={row.rank} />
                    </td>
                    <td className="px-3 sm:px-4 py-2.5 sm:py-3 min-w-[150px] sm:min-w-[180px]">
                      <div className="font-medium text-slate-900 break-words leading-snug">
                        {row.name || "—"}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                        ID: {row.identifier || "—"}
                      </div>
                    </td>
                    <td className="px-2.5 sm:px-4 py-2.5 sm:py-3 text-right text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
                      {formatInt(row.count)}
                    </td>
                    <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-right text-emerald-600 font-semibold tabular-nums whitespace-nowrap">
                      ${formatMoney(row.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Uniform Pagination Footer (pinned to bottom for equal-height alignment) */}
      <div className="mt-auto border-t border-slate-100 bg-slate-50/60 px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] sm:text-xs text-slate-500 tabular-nums">
          {filteredRows.length === 0
            ? "0 accounts"
            : `Showing ${startIdx + 1}–${Math.min(startIdx + TOP_ACCOUNTS_PAGE_SIZE, filteredRows.length)} of ${filteredRows.length}`}
        </p>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1 || filteredRows.length === 0}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            aria-label={`Previous page of ${title}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <ChevronLeft size={14} />
            <span className="hidden sm:inline">Prev</span>
          </button>

          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => {
              const active = pageNum === safePage;
              return (
                <button
                  key={pageNum}
                  type="button"
                  disabled={filteredRows.length === 0}
                  onClick={() => setPage(pageNum)}
                  aria-label={`Page ${pageNum} of ${title}`}
                  aria-current={active ? "page" : undefined}
                  className={`h-7 min-w-[28px] rounded-lg px-2 text-xs font-semibold tabular-nums transition ${
                    active
                      ? "text-white shadow-xs"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-45"
                  }`}
                  style={active ? { backgroundColor: accent } : undefined}
                >
                  {pageNum}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={safePage >= totalPages || filteredRows.length === 0}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            aria-label={`Next page of ${title}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </section>
  );
}

export default function DashboardPage() {
  const { profile, access, loading: adminLoading } = useAdmin();
  const settings = useSettings();
  const primary = settings?.primaryColor || "#135B9A";
  const accent = settings?.secondaryColor || "#F48E2B";

  const role = profile?.role || "customer";
  const overrides = access?.permissions;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [lastLoadedAt, setLastLoadedAt] = useState(null);

  // Single aggregated request (one HTTP call, parallel DB aggregations
  // server-side) — mirrors the async-IIFE fetch pattern used by the
  // Top-Up Insights page.
  useEffect(() => {
    if (adminLoading) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await adminFetch("/api/admin/dashboard-summary", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.message || "Failed to load dashboard summary.");
        if (!cancelled) {
          setData(json);
          setLastLoadedAt(new Date());
        }
      } catch (err) {
        if (!cancelled) setError(err.message || "Failed to load dashboard summary.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adminLoading, reloadKey]);

  const handleRefresh = useCallback(() => setReloadKey((k) => k + 1), []);

  const can = (perm) => hasPermission(role, perm, overrides);
  const canUsers = can("view_users");
  const canAdAccounts = can("view_ad_accounts");
  const canTopup = can("view_topup_insights");
  const canPayments = can("view_payment_methods");
  const canDeposits = can("view_deposits") || can("approve_deposits");
  const canTickets = can("view_tickets") || can("manage_tickets");

  // Dashboard sub-section permissions (view-only)
  const canViewTodaySellInsights = hasSectionPermission(role, "dashboard_today_sell_insights", "view", overrides);
  const canViewPlatformOperations = hasSectionPermission(role, "dashboard_platform_operations", "view", overrides);
  const canViewTopupPerformance = hasSectionPermission(role, "dashboard_topup_performance", "view", overrides);
  const canViewTopupGraph = hasSectionPermission(role, "dashboard_topup_graph", "view", overrides);
  const canViewTopAdAccounts = hasSectionPermission(role, "dashboard_top_ad_accounts", "view", overrides);

  const s = data?.summary || null;

  // Today's sell insights data
  const todayTopUp = s?.todayTopUp || 0;
  const todayCount = s?.todayTopUpCount || 0;
  const todayByRole = s?.todayByRole || {
    client: { amount: 0, count: 0, pct: 0 },
    admin: { amount: 0, count: 0, pct: 0 },
    keyManager: { amount: 0, count: 0, pct: 0 },
    accountManager: { amount: 0, count: 0, pct: 0 },
    supportExecutive: { amount: 0, count: 0, pct: 0 },
  };

  const chartSeries = useMemo(() => {
    const monthly = data?.monthly || [];
    return monthly.map((m) => ({
      ...m,
      axisLabel: `${String(m.month).padStart(2, "0")}/${String(m.year).slice(2)}`,
      fullLabel: formatMonthYear(m.year, m.month),
      totalAmount: Number(m.totalAmount || 0),
      total: Number(m.total || 0),
    }));
  }, [data?.monthly]);

  const total12Months = useMemo(
    () => chartSeries.reduce((acc, item) => acc + item.totalAmount, 0),
    [chartSeries]
  );
  const maxMonthlyAmount = useMemo(
    () => Math.max(0, ...chartSeries.map((m) => m.totalAmount)),
    [chartSeries]
  );
  const avgMonthlyAmount = chartSeries.length > 0 ? total12Months / chartSeries.length : 0;

  const isInitialLoading = loading && !data;

  // Platform & operations cards (permission-gated)
  const platformCards = [];
  if (canUsers) {
    platformCards.push({
      key: "clients",
      icon: Users,
      label: "Total Clients (Customers)",
      value: formatInt(s?.totalClients),
      sub: "Registered customer accounts",
      accent: primary,
    });
  }
  if (canAdAccounts) {
    const totalAccounts = Number(s?.totalAdAccounts || 0);
    const activeAccounts = Number(s?.activeAdAccounts || 0);
    const disabledAccounts = Number(s?.disabledAdAccounts || 0);
    platformCards.push(
      {
        key: "ad-total",
        icon: Megaphone,
        label: "Total Ad Accounts",
        value: formatInt(totalAccounts),
        sub: "All managed Meta accounts",
        accent,
      },
      {
        key: "ad-active",
        icon: CircleCheck,
        label: "Total Active Ad Accounts",
        value: formatInt(activeAccounts),
        sub: totalAccounts > 0 ? `${formatPct((activeAccounts / totalAccounts) * 100)} of total accounts` : "No ad accounts",
        accent: "#059669",
      },
      {
        key: "ad-disabled",
        icon: Ban,
        label: "Total Disabled Ad Accounts",
        value: formatInt(disabledAccounts),
        sub: totalAccounts > 0 ? `${formatPct((disabledAccounts / totalAccounts) * 100)} of total accounts` : "No ad accounts",
        accent: "#DC2626",
      },
      {
        key: "meta-balance",
        icon: Wallet,
        label: "Total Meta Balance",
        value: `$${formatMoney(s?.totalMetaBalance)}`,
        sub: "Active ad accounts only",
        accent: primary,
      }
    );
  }
  if (canDeposits) {
    platformCards.push({
      key: "deposits",
      icon: Banknote,
      label: "Total Approved Deposit Amount",
      value: `$${formatMoney(s?.approvedDeposits?.amount)}`,
      sub: `${formatInt(s?.approvedDeposits?.count)} approved transactions`,
      accent: "#059669",
    });
  }
  if (canPayments) {
    platformCards.push({
      key: "pay-methods",
      icon: CreditCard,
      label: "Total Number of Payment Methods",
      value: formatInt(s?.paymentMethodsCount),
      sub: "Configured payment channels",
      accent: "#1D4ED8",
    });
  }
  if (canTickets) {
    platformCards.push({
      key: "tickets",
      icon: LifeBuoy,
      label: "Total Open Tickets",
      value: formatInt(s?.openTickets),
      sub: "Unresolved support tickets",
      accent: "#D97706",
    });
  }

  // Month-over-Month top-up trend from real API totals
  const currentMonthAmt = Number(s?.currentMonthTopUp || 0);
  const lastMonthAmt = Number(s?.lastMonthTopUp || 0);
  const monthTrend =
    lastMonthAmt > 0 ? ((currentMonthAmt - lastMonthAmt) / lastMonthAmt) * 100 : null;

  const roleCards = canViewTopupPerformance
    ? [
        {
          key: "topup-client",
          icon: User,
          label: "Lifetime Top-Up by Client",
          amount: s?.byRole?.client?.amount,
          pct: s?.byRole?.client?.pct,
          accent: primary,
        },
        {
          key: "topup-admin",
          icon: ShieldCheck,
          label: "Lifetime Top-Up by Admin",
          amount: s?.byRole?.admin?.amount,
          pct: s?.byRole?.admin?.pct,
          accent,
        },
        {
          key: "topup-key",
          icon: KeyRound,
          label: "Lifetime Top-Up by Key Manager",
          amount: s?.byRole?.keyManager?.amount,
          pct: s?.byRole?.keyManager?.pct,
          accent: "#059669",
        },
        {
          key: "topup-am",
          icon: Briefcase,
          label: "Lifetime Top-Up by Account Manager",
          amount: s?.byRole?.accountManager?.amount,
          pct: s?.byRole?.accountManager?.pct,
          accent: "#0E4373",
        },
      ]
    : [];

  const hasAnyMetric = platformCards.length > 0 || canViewTopupPerformance || canViewTopupGraph || canViewTopAdAccounts || canViewTodaySellInsights;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Dashboard Overview
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Live
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 sm:mt-1">
            Real-time platform statistics, top-up performance, and account leaderboards
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {lastLoadedAt ? (
            <span className="hidden sm:inline-flex items-center rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-500 tabular-nums">
              Updated {formatTime(lastLoadedAt)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl sm:rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-xs sm:text-sm text-red-800 shadow-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle size={17} className="shrink-0 text-red-600" />
            <span className="font-medium">{error}</span>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Today Sell Insights Section */}
      {canViewTodaySellInsights && !isInitialLoading ? (
        <section aria-label="Today's sell insights">
          <SectionHeading
            title="Today Sell Insights"
            description="Real-time top-up performance for today by role"
            badge="7 metrics"
          />
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5 sm:gap-4 mb-4 sm:mb-6">
            {/* Card 1: Today Total Topup */}
            <SummaryCard
              icon={ArrowUpCircle}
              label="Today Total Topup"
              value={`$${formatMoney(todayTopUp)}`}
              sub={`${formatInt(todayCount)} transactions`}
              accent={accent}
              featured
            />
            {/* Card 2: Today Total Transaction */}
            <SummaryCard
              icon={Banknote}
              label="Today Total Transaction"
              value={formatInt(todayCount)}
              sub="Total transactions today"
              accent="#1D4ED8"
            />
            {/* Card 3: Topup By User (Client) */}
            <SummaryCard
              icon={User}
              label="Topup By User"
              value={`$${formatMoney(todayByRole.client?.amount || 0)}`}
              sub={`${formatPct(todayByRole.client?.pct || 0)} of today's total`}
              accent={primary}
            />
            {/* Card 4: Topup By Admin */}
            <SummaryCard
              icon={ShieldCheck}
              label="Topup By Admin"
              value={`$${formatMoney(todayByRole.admin?.amount || 0)}`}
              sub={`${formatPct(todayByRole.admin?.pct || 0)} of today's total`}
              accent={accent}
            />
            {/* Card 5: Topup By Key Manager */}
            <SummaryCard
              icon={KeyRound}
              label="Topup By Key Manager"
              value={`$${formatMoney(todayByRole.keyManager?.amount || 0)}`}
              sub={`${formatPct(todayByRole.keyManager?.pct || 0)} of today's total`}
              accent="#059669"
            />
            {/* Card 6: Topup By Account Manager */}
            <SummaryCard
              icon={Briefcase}
              label="Topup By Account Manager"
              value={`$${formatMoney(todayByRole.accountManager?.amount || 0)}`}
              sub={`${formatPct(todayByRole.accountManager?.pct || 0)} of today's total`}
              accent="#0E4373"
            />
            {/* Card 7: Topup By Support Executive */}
            <SummaryCard
              icon={LifeBuoy}
              label="Topup By Support Executive"
              value={`$${formatMoney(todayByRole.supportExecutive?.amount || 0)}`}
              sub={`${formatPct(todayByRole.supportExecutive?.pct || 0)} of today's total`}
              accent="#D97706"
            />
          </div>
        </section>
      ) : null}

      {isInitialLoading ? (
        <DashboardSkeleton />
      ) : !hasAnyMetric ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center shadow-sm">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
            <ShieldAlert size={22} />
          </span>
          <p className="mt-3 text-sm font-semibold text-slate-800">No Metrics Available</p>
          <p className="mt-1 text-xs text-slate-500">
            Your role does not have permission to view dashboard metrics.
          </p>
        </div>
      ) : (
        <div className={`space-y-6 sm:space-y-8 transition-opacity duration-200 ${loading ? "opacity-75" : "opacity-100"}`}>
          {/* Section 1: Platform & Operations KPIs */}
          {canViewPlatformOperations && platformCards.length > 0 ? (
            <section aria-label="Platform and operations metrics">
              <SectionHeading
                title="Platform & Operations"
                description="Live snapshot of customers, Meta ad accounts, deposits, and support queue"
                badge={`${platformCards.length} metrics`}
              />
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {platformCards.map((card) => (
                  <SummaryCard
                    key={card.key}
                    icon={card.icon}
                    label={card.label}
                    value={card.value}
                    sub={card.sub}
                    accent={card.accent}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {/* Section 2: Top-Up Revenue & Role Breakdown */}
          {canViewTopupPerformance ? (
            <section aria-label="Top-up performance and role attribution">
              <SectionHeading
                title="Top-Up Performance"
                description="Lifetime volume, monthly velocity, and attribution across staff and client roles"
              />
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-4">
                <SummaryCard
                  icon={ArrowUpCircle}
                  label="Total Top-Up Amount (Lifetime)"
                  value={`$${formatMoney(s?.lifetimeTopUp)}`}
                  sub={`${formatInt(s?.lifetimeTopUpCount)} total transactions`}
                  accent={accent}
                  featured
                  className="col-span-2 md:col-span-1"
                />
                <SummaryCard
                  icon={CalendarRange}
                  label="Current Month's Top-Up Amount"
                  value={`$${formatMoney(s?.currentMonthTopUp)}`}
                  sub={`${monthLabel(s?.currentMonth?.year, s?.currentMonth?.month) || "Current month"}${
                    s?.currentMonthTopUpCount != null ? ` · ${formatInt(s.currentMonthTopUpCount)} txns` : ""
                  }`}
                  accent={primary}
                  trend={monthTrend}
                />
                <SummaryCard
                  icon={CalendarMinus}
                  label="Last Month's Top-Up Amount"
                  value={`$${formatMoney(s?.lastMonthTopUp)}`}
                  sub={`${monthLabel(s?.lastMonth?.year, s?.lastMonth?.month) || "Last month"}${
                    s?.lastMonthTopUpCount != null ? ` · ${formatInt(s.lastMonthTopUpCount)} txns` : ""
                  }`}
                  accent="#475569"
                />
              </div>

              <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4 mt-2.5 sm:mt-4">
                {roleCards.map((rc) => (
                  <RoleBreakdownCard
                    key={rc.key}
                    icon={rc.icon}
                    label={rc.label}
                    value={`$${formatMoney(rc.amount)}`}
                    pct={rc.pct}
                    accent={rc.accent}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {/* Section 3: Top-Up Graph */}
          {canViewTopupGraph ? (
            <section
              aria-label="Top-up 12 month trend chart"
              className="bg-white rounded-xl sm:rounded-2xl border border-slate-200/90 p-4 sm:p-6 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 mb-4 sm:mb-5">
                <div className="flex items-start gap-2.5 sm:gap-3">
                  <span
                    className="mt-0.5 flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg sm:rounded-xl"
                    style={{ backgroundColor: `${accent}15`, color: accent }}
                  >
                    <ChartColumn className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
                  </span>
                  <div>
                    <h2 className="text-sm sm:text-lg font-semibold text-slate-900">
                      Top-Up Graph
                    </h2>
                    <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                      Top-up volume (USD) per month — hover or tap a bar for transaction details.
                    </p>
                  </div>
                </div>

                <span
                  className="inline-flex items-center rounded-full px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold text-white shadow-xs"
                  style={{ backgroundColor: accent }}
                >
                  Rolling last 12 months
                </span>
              </div>

              {chartSeries.length === 0 ||
              chartSeries.every((m) => m.totalAmount === 0 && m.total === 0) ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-50 text-slate-400">
                    <ChartColumn size={18} />
                  </span>
                  <p className="mt-3 text-sm font-medium text-slate-700">No top-up data found</p>
                  <p className="mt-1 text-xs text-slate-400">
                    No top-up transactions recorded for the last 12 months.
                  </p>
                </div>
              ) : (
                <>
                  <div className="h-[220px] sm:h-[280px] lg:h-[300px] w-full">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        data={chartSeries}
                        margin={{ top: 8, right: 6, left: -8, bottom: 2 }}
                      >
                        <CartesianGrid stroke="#eef1f5" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="axisLabel"
                          tick={{ fontSize: 10, fill: "#64748b" }}
                          tickLine={false}
                          axisLine={false}
                          minTickGap={10}
                          dy={6}
                        />
                        <YAxis
                          tick={{ fontSize: 10, fill: "#64748b" }}
                          tickLine={false}
                          axisLine={false}
                          width={52}
                          tickFormatter={formatCompactMoney}
                        />
                        <Tooltip
                          cursor={{ fill: "#f8fafc" }}
                          content={<TopUpChartTooltip />}
                        />
                        <Bar
                          dataKey="totalAmount"
                          fill={accent}
                          radius={[5, 5, 0, 0]}
                          maxBarSize={42}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 mt-4 pt-3 border-t border-slate-100 text-[11px] sm:text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: accent }}
                      />
                      Top-up amount (USD)
                    </span>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:gap-6 text-slate-600 tabular-nums">
                      <span>
                        12-Mo Total:{" "}
                        <strong className="font-semibold text-slate-900">
                          ${formatMoney(total12Months)}
                        </strong>
                      </span>
                      <span>
                        Monthly Avg:{" "}
                        <strong className="font-semibold text-slate-900">
                          ${formatMoney(avgMonthlyAmount)}
                        </strong>
                      </span>
                      <span>
                        Peak:{" "}
                        <strong className="font-semibold text-slate-900">
                          ${formatMoney(maxMonthlyAmount)}
                        </strong>
                      </span>
                    </div>
                  </div>
                </>
              )}
            </section>
          ) : null}

          {/* Section 4: Top 30 Ad Accounts Leaderboards (equal height across all viewports) */}
          {canViewTopAdAccounts ? (
            <section aria-label="Top 30 ad accounts leaderboards">
              <SectionHeading
                title="Top Ad Accounts"
                description="Highest-volume accounts ranked by top-up amount"
              />
              <div className="grid grid-cols-1 xl:grid-cols-2 auto-rows-fr gap-4 sm:gap-6 items-stretch">
                <TopAccountsTable
                  title="Lifetime Top 30 Accounts"
                  subtitle="Ranked by lifetime top-up amount (highest first)"
                  rows={data?.topLifetime || []}
                  loading={isInitialLoading}
                  icon={Trophy}
                  accent={accent}
                />
                <TopAccountsTable
                  title={`Top 30 Ad Accounts (${
                    monthLabel(s?.lastMonth?.year, s?.lastMonth?.month) || "Last Month"
                  })`}
                  subtitle="Ranked by previous calendar month top-up amount (highest first)"
                  rows={data?.topLastMonth || []}
                  loading={isInitialLoading}
                  icon={Trophy}
                  accent={primary}
                />
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
