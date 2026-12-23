"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  CalendarRange,
  ChartColumn,
  Clock,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { RefreshCw } from "lucide-react";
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
import { adminFetch } from "@/lib/adminFetch";
import { formatDateTime, formatMonthYear } from "@/lib/dateFormat";

function formatMonthName(month, year) {
  const date = new Date(year, month - 1);
  return date.toLocaleString("default", { month: "long", year: "numeric" });
}

function formatMonthYearFull(month, year) {
  const date = new Date(year, month - 1);
  return date.toLocaleString("default", { month: "long" }) + " - " + year;
}

const MONTH_OPTIONS = [
  { value: 6, label: "Last 6 months" },
  { value: 12, label: "Last 12 months" },
  { value: 24, label: "Last 24 months" },
];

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

function PageSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading top-up summary">
      <div className="animate-pulse space-y-2">
        <div className="h-3 w-28 rounded bg-slate-200" />
        <div className="h-7 w-56 rounded bg-slate-200" />
        <div className="h-4 w-80 max-w-full rounded bg-slate-200" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="animate-pulse rounded-xl border border-slate-200 bg-white p-5">
            <div className="h-3 w-24 rounded bg-slate-200" />
            <div className="mt-3 h-7 w-32 rounded bg-slate-200" />
            <div className="mt-2 h-3 w-28 rounded bg-slate-100" />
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

export default function TopUpSummaryPage() {
  const settings = useSettings();
  const accent = settings?.secondaryColor || "#F48E2B";
  const primary = settings?.primaryColor || "#135B9A";

  const [months, setMonths] = useState(12);

  const insightsQuery = useQuery({
    queryKey: ["admin", "top-up-insights", "summary", "monthly", months],
    queryFn: async () => {
      const res = await adminFetch(
        `/api/admin/top-up-insights?uid=all&breakdown=monthly&months=${months}`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to load top-up summary.");
      }
      return data;
    },
    placeholderData: (previousData) => previousData,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const summaryQuery = useQuery({
    queryKey: ["admin", "dashboard-summary", "top-up-summary"],
    queryFn: async () => {
      const res = await adminFetch("/api/admin/dashboard-summary", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to load top-up summary.");
      }
      return data;
    },
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const monthlyData = insightsQuery.data ?? null;
  const summaryData = summaryQuery.data ?? null;
  const loading =
    !monthlyData && !summaryData && (insightsQuery.isPending || summaryQuery.isPending);
  const refreshing =
    !loading && (insightsQuery.isFetching || summaryQuery.isFetching);
  const bothFailed = insightsQuery.isError && summaryQuery.isError;
  const error = bothFailed
    ? insightsQuery.error?.message || summaryQuery.error?.message || "Failed to load top-up summary."
    : "";
  const latestUpdate = Math.max(
    insightsQuery.dataUpdatedAt || 0,
    summaryQuery.dataUpdatedAt || 0
  );
  const lastUpdated = latestUpdate ? new Date(latestUpdate) : null;

  const refreshAll = () => {
    insightsQuery.refetch();
    summaryQuery.refetch();
  };

  const summary = summaryData?.summary || {};

  const rawMonthly =
    Array.isArray(monthlyData?.monthly) && monthlyData.monthly.length > 0
      ? monthlyData.monthly
      : (summaryData?.monthly || []).slice(-months);
  const monthlySeries = rawMonthly.map((m) => ({
    key: m.key || `${m.year}-${m.month}`,
    year: Number(m.year),
    month: Number(m.month),
    total: Number(m.total || 0),
    totalAmount: Number(m.totalAmount || 0),
    axisLabel: `${String(m.month).padStart(2, "0")}/${String(m.year).slice(2)}`,
    fullLabel: formatMonthYear(m.year, m.month),
  }));

  const currentYear = new Date().getFullYear();

  const lifetimeAmount = Number(
    monthlyData?.lifetimeAmount ?? summary.lifetimeTopUp ?? 0
  );
  const lifetimeTotal = Number(monthlyData?.lifetimeTotal ?? summary.lifetimeTopUpCount ?? 0);
  const yearAmount = Number(
    monthlyData?.yearAmount ??
      monthlySeries
        .filter((m) => m.year === currentYear)
        .reduce((sum, m) => sum + m.totalAmount, 0)
  );
  const yearTotal = Number(
    monthlyData?.yearTotal ??
      monthlySeries
        .filter((m) => m.year === currentYear)
        .reduce((sum, m) => sum + m.total, 0)
  );

  const windowTotalAmount = monthlySeries.reduce((sum, m) => sum + m.totalAmount, 0);
  const windowTotalCount = monthlySeries.reduce((sum, m) => sum + m.total, 0);
  const avgMonthlyAmount = monthlySeries.length > 0 ? windowTotalAmount / monthlySeries.length : 0;

  const peakMonth =
    monthlySeries.length === 0
      ? null
      : monthlySeries.reduce(
          (best, m) => (m.totalAmount > best.totalAmount ? m : best),
          monthlySeries[0]
        );

  const chartHasData = monthlySeries.some((m) => m.totalAmount > 0 || m.total > 0);

  const currentMonthTopUp = Number(summary.currentMonthTopUp ?? 0);
  const lastMonthTopUp = Number(summary.lastMonthTopUp ?? 0);
  const momPct = lastMonthTopUp > 0 ? ((currentMonthTopUp - lastMonthTopUp) / lastMonthTopUp) * 100 : null;
  const momLabel =
    momPct == null
      ? "No prior-month baseline"
      : `${momPct >= 0 ? "+" : ""}${momPct.toFixed(1)}% vs last month`;

  const currentMonthInfo = summary.currentMonth || { year: new Date().getFullYear(), month: new Date().getMonth() + 1 };
  const lastMonthInfo = summary.lastMonth || { 
    year: new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear(), 
    month: new Date().getMonth() === 0 ? 12 : new Date().getMonth() 
  };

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
      : lifetimeAmount > 0
        ? (amount / lifetimeAmount) * 100
        : 0;
    return { ...row, amount, count, pct: Math.max(0, Math.min(100, pct)) };
  });

  const kpis = [
    {
      label: "Lifetime Top-Up",
      value: `$${formatMoney(lifetimeAmount)}`,
      sub: `${formatInt(lifetimeTotal)} total transactions`,
      icon: Wallet,
      accent,
    },
    {
      label: `This Year Top-Up (${currentYear})`,
      value: `$${formatMoney(yearAmount)}`,
      sub: `${formatInt(yearTotal)} transactions`,
      icon: CalendarRange,
      accent: primary,
    },
    {
      label: `${formatMonthName(currentMonthInfo.month, currentMonthInfo.year)} Top-Up`,
      value: `$${formatMoney(currentMonthTopUp)}`,
      sub: `${formatInt(summary.currentMonthTopUpCount)} transactions · ${momLabel}`,
      icon: TrendingUp,
      accent,
    },
    {
      label: `${formatMonthName(lastMonthInfo.month, lastMonthInfo.year)} Top-Up`,
      value: `$${formatMoney(lastMonthTopUp)}`,
      sub: `${formatInt(summary.lastMonthTopUpCount)} transactions`,
      icon: TrendingUp,
      accent: "#059669",
    },
    {
      label: `Monthly Average (${months} mo)`,
      value: `$${formatMoney(avgMonthlyAmount)}`,
      sub: `${formatInt(windowTotalCount)} transactions in window`,
      icon: ChartColumn,
      accent: primary,
    },
    {
      label: "Peak Month in Window",
      value: peakMonth ? `$${formatMoney(peakMonth.totalAmount)}` : "$0.00",
      sub: peakMonth ? `${peakMonth.fullLabel} · ${formatInt(peakMonth.total)} transactions` : "No data yet",
      icon: ArrowUpRight,
      accent: "#059669",
    },
  ];

  const tableRows = [...monthlySeries].reverse();

  if (loading && !monthlyData && !summaryData) {
    return <PageSkeleton />;
  }

  if (error && !monthlyData && !summaryData) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-red-900">Failed to load top-up summary</p>
            <p className="mt-1 text-sm text-red-700">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => refreshAll()}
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
            Topup Summary
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Aggregated top-up totals across all ad accounts for lifetime, yearly, and monthly views.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastUpdated ? (
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              <Clock size={12} />
              Updated {formatDateTime(lastUpdated)}
            </span>
          ) : null}
          <select
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            aria-label="Select summary month range"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 sm:text-sm"
          >
            {MONTH_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => refreshAll()}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
          >
            <RefreshCw size={14} className={loading || refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
          <Link
            href="/admin/top-up-insights"
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-95 sm:text-sm"
            style={{ backgroundColor: accent }}
          >
            Detailed Insights <ArrowUpRight size={14} />
          </Link>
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
            onClick={() => refreshAll()}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : null}

      <section aria-label="Top-up summary metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {kpis.map((card) => (
          <StatCard key={card.label} {...card} />
        ))}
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
                <h2 className="text-base font-semibold text-slate-900">Monthly Top-Up Volume</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Top-up amount (USD) per calendar month — hover a bar for transactions &amp; amount.
                </p>
              </div>
            </div>
            <span
              className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold text-white"
              style={{ backgroundColor: accent }}
            >
              Last {months} months
            </span>
          </div>

          {!chartHasData ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-50 text-slate-400">
                <ChartColumn size={18} />
              </span>
              <p className="mt-3 text-sm font-medium text-slate-700">No top-up data found</p>
              <p className="mt-1 text-xs text-slate-400">
                No top-up transactions recorded for the selected period.
              </p>
            </div>
          ) : (
            <>
              <div className="h-[250px] w-full sm:h-[300px]">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={monthlySeries} margin={{ top: 8, right: 6, left: -8, bottom: 2 }}>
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
              <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3 text-[11px] text-slate-600 sm:text-xs">
                <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: accent }}
                  />
                  Top-up amount (USD)
                </span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                  <span>
                    Window Total:{" "}
                    <strong className="font-semibold text-slate-900">
                      ${formatMoney(windowTotalAmount)}
                    </strong>
                  </span>
                  <span>
                    Monthly Avg:{" "}
                    <strong className="font-semibold text-slate-900">
                      ${formatMoney(avgMonthlyAmount)}
                    </strong>
                  </span>
                </div>
              </div>
            </>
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
                Lifetime attribution · ${formatMoney(lifetimeAmount)}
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

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Monthly Breakdown</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {tableRows.length} month{tableRows.length === 1 ? "" : "s"} · window total $
              {formatMoney(windowTotalAmount)}
            </p>
          </div>
        </div>

        {tableRows.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-400">No monthly data available.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  <th className="px-4 py-3 sm:px-5">Month</th>
                  <th className="px-4 py-3 text-right sm:px-5">Transactions</th>
                  <th className="px-4 py-3 text-right sm:px-5">Top-Up Amount</th>
                  <th className="px-4 py-3 text-right sm:px-5">Growth</th>
                  <th className="px-4 py-3 sm:px-5">Share of Window</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tableRows.map((row, index) => {
                  const share =
                    windowTotalAmount > 0 ? (row.totalAmount / windowTotalAmount) * 100 : 0;
                  
                  // Calculate growth compared to previous month
                  const prevRow = tableRows[index + 1]; // tableRows is reversed (newest first)
                  let growth = null;
                  let growthLabel = "—";
                  if (prevRow && prevRow.totalAmount > 0) {
                    growth = ((row.totalAmount - prevRow.totalAmount) / prevRow.totalAmount) * 100;
                    growthLabel = `${growth >= 0 ? "+" : ""}${growth.toFixed(1)}%`;
                  } else if (prevRow && prevRow.totalAmount === 0 && row.totalAmount > 0) {
                    growthLabel = "New";
                  }
                  
                  const growthColor = growth === null ? "text-slate-400" : growth > 0 ? "text-emerald-700" : growth < 0 ? "text-red-600" : "text-slate-600";
                  
                  return (
                    <tr key={row.key} className="transition-colors hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-800 sm:px-5">
                        {formatMonthYearFull(row.month, row.year)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-600 sm:px-5">
                        {formatInt(row.total)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-emerald-700 sm:px-5">
                        ${formatMoney(row.totalAmount)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums sm:px-5" style={{ color: growthColor }}>
                        {growthLabel}
                      </td>
                      <td className="px-4 py-3 sm:px-5">
                        <div className="flex items-center gap-2.5">
                          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 sm:w-32">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(0, Math.min(100, share))}%`,
                                backgroundColor: accent,
                              }}
                            />
                          </div>
                          <span className="w-12 text-right text-xs tabular-nums text-slate-500">
                            {share.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
