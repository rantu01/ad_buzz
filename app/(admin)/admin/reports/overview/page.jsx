"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  AlertCircle,
  Banknote,
  BarChart3,
  CreditCard,
  History,
  LifeBuoy,
  Megaphone,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
  Layers,
  ChevronRight,
  ChartColumn,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { useAdmin } from "../../components/AdminProvider";
import { adminFetch } from "@/lib/adminFetch";
import { getAllowedRoutes } from "@/lib/permissions";
import { formatDateTime, formatMonthYear } from "@/lib/dateFormat";

function formatMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatInt(val) {
  const n = Number(val || 0);
  return Number.isFinite(n) ? Math.round(n).toLocaleString() : "0";
}

function formatCompactMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "$0";
  if (Math.abs(n) >= 1000000) return `$${(n / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
  if (Math.abs(n) >= 1000) return `$${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `$${Math.round(n)}`;
}

function TopUpTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xl">
      <p className="text-xs font-semibold text-slate-900">{row.fullLabel}</p>
      <p className="mt-1 text-xs text-slate-500">
        Transactions: <span className="font-semibold text-slate-800 tabular-nums">{formatInt(row.total)}</span>
      </p>
      <p className="text-xs text-slate-500">
        Amount: <span className="font-semibold text-slate-800 tabular-nums">${formatMoney(row.totalAmount)}</span>
      </p>
    </div>
  );
}

function StatCard({ label, value, sub, icon: Icon, accent }) {
  return (
    <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 sm:text-sm">{label}</p>
          <p className="mt-1 break-words text-xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
            {value}
          </p>
          {sub ? <p className="mt-1 text-xs text-slate-400">{sub}</p> : null}
        </div>
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: `${accent}14`, color: accent }}
        >
          <Icon size={18} />
        </span>
      </div>
    </article>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading report overview">
      <div className="animate-pulse space-y-2">
        <div className="h-3 w-28 rounded bg-slate-200" />
        <div className="h-7 w-56 rounded bg-slate-200" />
        <div className="h-4 w-80 max-w-full rounded bg-slate-200" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="animate-pulse rounded-xl border border-slate-200 bg-white p-5">
            <div className="h-3 w-24 rounded bg-slate-200" />
            <div className="mt-3 h-7 w-28 rounded bg-slate-200" />
            <div className="mt-2 h-3 w-32 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2" />
        <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white p-5" />
      </div>
    </div>
  );
}

export default function ReportInsightsOverviewPage() {
  const settings = useSettings();
  const { profile, access } = useAdmin();
  const accent = settings?.secondaryColor || "#F48E2B";
  const primary = settings?.primaryColor || "#135B9A";

  const overviewQuery = useQuery({
    queryKey: ["admin", "reports", "overview"],
    queryFn: async () => {
      const [summaryRes, reportRes] = await Promise.all([
        adminFetch("/api/admin/dashboard-summary", { cache: "no-store" }),
        adminFetch("/api/admin/reports?type=overview", { cache: "no-store" }),
      ]);
      const [summaryJson, reportJson] = await Promise.all([
        summaryRes.json().catch(() => ({})),
        reportRes.json().catch(() => ({})),
      ]);
      const summaryOk = summaryRes.ok && summaryJson.success;
      const reportOk = reportRes.ok && reportJson.success;
      if (!summaryOk && !reportOk) {
        throw new Error(
          summaryJson.message || reportJson.message || "Failed to load report overview."
        );
      }
      return {
        summaryData: summaryOk ? summaryJson : null,
        overviewReport: reportOk ? reportJson.data || null : null,
      };
    },
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const summaryData = overviewQuery.data?.summaryData ?? null;
  const overviewReport = overviewQuery.data?.overviewReport ?? null;
  const loading = overviewQuery.isLoading;
  const refreshing = overviewQuery.isFetching && !overviewQuery.isLoading;
  const error = overviewQuery.isError
    ? overviewQuery.error?.message || "Failed to load report overview."
    : "";
  const lastUpdated = overviewQuery.dataUpdatedAt
    ? new Date(overviewQuery.dataUpdatedAt)
    : null;

  const summary = summaryData?.summary || {};
  const report = overviewReport || {};

  const role = profile?.role || "customer";
  const allowed = getAllowedRoutes(role, access?.permissions);

  const chartSeries = (summaryData?.monthly || report.monthly || []).map((m) => ({
    key: m.key || `${m.year}-${m.month}`,
    year: Number(m.year),
    month: Number(m.month),
    total: Number(m.total || 0),
    totalAmount: Number(m.totalAmount || 0),
    axisLabel: `${String(m.month).padStart(2, "0")}/${String(m.year).slice(2)}`,
    fullLabel: formatMonthYear(m.year, m.month),
  }));

  const chartHasData = chartSeries.some((m) => m.totalAmount > 0 || m.total > 0);

  const currentMonthTopUp = Number(summary.currentMonthTopUp ?? 0);
  const lastMonthTopUp = Number(summary.lastMonthTopUp ?? 0);
  const momPct =
    lastMonthTopUp > 0 ? ((currentMonthTopUp - lastMonthTopUp) / lastMonthTopUp) * 100 : null;
  const momLabel =
    momPct == null
      ? "No prior-month baseline"
      : `${momPct >= 0 ? "+" : ""}${momPct.toFixed(1)}% vs last month`;

  const roleRows = [
    { key: "client", label: "By Client", color: accent },
    { key: "admin", label: "By Admin", color: primary },
    { key: "supportExecutive", label: "Support Executives", color: "#8B5CF6" },
    { key: "keyManager", label: "By Key Manager", color: "#10B981" },
    { key: "accountManager", label: "By Account Manager", color: "#3B82F6" },
  ].map((row) => {
    const data = (summary.byRole || {})[row.key] || {};
    const amount = Number(data.amount || 0);
    const count = Number(data.count || 0);
    const pct = Number.isFinite(Number(data.pct))
      ? Number(data.pct)
      : summary.lifetimeTopUp > 0
        ? (amount / Number(summary.lifetimeTopUp)) * 100
        : 0;
    return { ...row, amount, count, pct: Math.max(0, Math.min(100, pct)) };
  });

  const kpis = [
    {
      label: "Total Clients",
      value: formatInt(summary.totalClients ?? report.totalUsers),
      sub: "Registered customer accounts",
      icon: Users,
      accent: primary,
    },
    {
      label: "Total Ad Accounts",
      value: formatInt(summary.totalAdAccounts ?? report.adAccounts),
      sub: `${formatInt(summary.activeAdAccounts)} active · ${formatInt(summary.disabledAdAccounts)} disabled`,
      icon: Megaphone,
      accent: primary,
    },
    {
      label: "Total Meta Balance",
      value: `$${formatMoney(summary.totalMetaBalance)}`,
      sub: "Active Meta accounts only",
      icon: Wallet,
      accent: "#059669",
    },
    {
      label: "Approved Deposits",
      value: `$${formatMoney(summary.approvedDeposits?.amount ?? report.approvedDepositsTotal)}`,
      sub: `${formatInt(summary.approvedDeposits?.count)} approved transactions`,
      icon: Banknote,
      accent: "#059669",
    },
    {
      label: "Lifetime Top-Up",
      value: `$${formatMoney(summary.lifetimeTopUp)}`,
      sub: `${formatInt(summary.lifetimeTopUpCount)} transactions`,
      icon: TrendingUp,
      accent,
    },
    {
      label: "This Month's Top-Up",
      value: `$${formatMoney(currentMonthTopUp)}`,
      sub: `${formatInt(summary.currentMonthTopUpCount)} transactions · ${momLabel}`,
      icon: ChartColumn,
      accent,
    },
    {
      label: "Open Support Tickets",
      value: formatInt(summary.openTickets),
      sub: "Unresolved support requests",
      icon: LifeBuoy,
      accent: "#3B82F6",
    },
    {
      label: "Payment Gateways",
      value: formatInt(summary.paymentMethodsCount),
      sub: "Configured payment methods",
      icon: CreditCard,
      accent: "#6366F1",
    },
  ];

  const quickLinks = [
    { label: "Ad Accounts Overview", href: "/admin/ad-accounts", key: "ad-accounts", description: "Account balances, status, and top-up activity", icon: Megaphone },
    { label: "Ad Accounts Summary", href: "/admin/ad-accounts/summary", key: "ad-accounts", description: "Aggregated spend cap, spend, and balance totals", icon: Layers },
    { label: "Topup Summary", href: "/admin/top-up-insights/summary", key: "top-up-insights", description: "Lifetime, yearly, and monthly top-up totals", icon: TrendingUp },
    { label: "Topup Insights", href: "/admin/top-up-insights", key: "top-up-insights", description: "Day-wise and month-wise transaction details", icon: BarChart3 },
    { label: "Balance Logs", href: "/admin/balance-logs", key: "balance-logs", description: "Complete wallet and top-up ledger", icon: History },
    { label: "Full Reports", href: "/admin/reports", key: "reports", description: "Financial, users, and ad-spend reports", icon: BarChart3 },
  ].filter((item) => allowed.includes(item.key));

  if (loading && !summaryData && !overviewReport) {
    return <OverviewSkeleton />;
  }

  if (error && !summaryData && !overviewReport) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-red-900">Failed to load report overview</p>
            <p className="mt-1 text-sm text-red-700">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => overviewQuery.refetch()}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
        >
          <RefreshCw size={13} /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary">
            Report &amp; Insights
          </p>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Consolidated snapshot of platform growth, top-up revenue, and operations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastUpdated ? (
            <span className="text-xs text-slate-400">
              Last updated {formatDateTime(lastUpdated)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => overviewQuery.refetch()}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
          >
            <RefreshCw size={14} className={loading || refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm"
        >
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button
            type="button"
            onClick={() => overviewQuery.refetch()}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : null}

      <section aria-label="Platform key metrics">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {kpis.map((card) => (
            <StatCard key={card.label} {...card} />
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <span
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: `${accent}14`, color: accent }}
              >
                <ChartColumn size={18} />
              </span>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Top-Up Trend</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Monthly top-up volume (USD) across the last 12 months.
                </p>
              </div>
            </div>
            <span
              className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold text-white"
              style={{ backgroundColor: accent }}
            >
              Rolling 12 months
            </span>
          </div>

          {!chartHasData ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-50 text-slate-400">
                <ChartColumn size={18} />
              </span>
              <p className="mt-3 text-sm font-medium text-slate-700">No top-up data found</p>
              <p className="mt-1 text-xs text-slate-400">
                Top-up transactions will appear here once recorded.
              </p>
            </div>
          ) : (
            <div className="h-[240px] w-full sm:h-[280px]">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={chartSeries} margin={{ top: 8, right: 6, left: -8, bottom: 2 }}>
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
                  <Tooltip cursor={{ fill: "#f8fafc" }} content={<TopUpTooltip />} />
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
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex items-start gap-2.5">
            <span
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: `${primary}14`, color: primary }}
            >
              <Users size={18} />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Top-Up by Role</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Lifetime attribution · ${formatMoney(summary.lifetimeTopUp)}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {roleRows.map((row) => (
              <div key={row.key}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-slate-600">{row.label}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    ${formatMoney(row.amount)}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${row.pct}%`, backgroundColor: row.color }}
                  />
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span>{formatInt(row.count)} transactions</span>
                  <span className="tabular-nums">{row.pct.toFixed(1)}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {quickLinks.length > 0 ? (
        <section aria-label="Related reports">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Explore Reports</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {quickLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                    style={{ backgroundColor: `${accent}14`, color: accent }}
                  >
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900 group-hover:text-primary">
                      {item.label}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">{item.description}</span>
                  </span>
                  <ChevronRight
                    size={16}
                    className="mt-1 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500"
                  />
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
