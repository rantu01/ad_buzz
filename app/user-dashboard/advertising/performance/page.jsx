"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Wallet, Target, Users, MousePointerClick, TrendingUp, BarChart3 } from "lucide-react";
import {
  Card, MetricCard, ErrorState, formatMoney, formatNumber, formatPercent,
} from "@/app/Component/Advertising/ui";
import {
  AccountSelector, DateRangeControl, RefreshButton, MetricTabs,
} from "@/app/Component/Advertising/controls";
import { useAdvertisingData } from "@/app/Component/Advertising/useAdvertising";

const PerformanceChart = dynamic(
  () => import("@/app/Component/Advertising/charts").then((module) => module.PerformanceChart),
  { loading: () => <div className="h-[220px] w-full animate-pulse rounded-b-xl bg-slate-50 sm:h-[280px] lg:h-[300px]" /> }
);
const BreakdownBars = dynamic(
  () => import("@/app/Component/Advertising/charts").then((module) => module.BreakdownBars),
  { loading: () => <div className="space-y-3 p-4"><div className="h-3 animate-pulse rounded bg-slate-100" /></div> }
);

export default function CustomerPerformancePage() {
  // Accounts, main metrics and breakdowns all start in the same render. The
  // main request omits accountId when none was explicitly chosen, so the
  // service resolves the first assigned account without a client waterfall.
  const accountsQ = useAdvertisingData("/api/advertising/accounts");
  const accounts = useMemo(() => accountsQ.data?.accounts || [], [accountsQ.data]);
  const [accountId, setAccountId] = useState("");
  const activeAccountId = accountId || accounts[0]?.metaAccountId || "";
  const [range, setRange] = useState("last_30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [metric, setMetric] = useState("spend");
  const [groupBy, setGroupBy] = useState("daily");
  const [refreshToken, setRefreshToken] = useState(0);

  const rangeParams = useMemo(() => {
    const p = new URLSearchParams({ range, breakdown: "0" });
    if (range === "custom") { p.set("from", from); p.set("to", to); }
    return p;
  }, [range, from, to]);

  const url = useMemo(() => {
    const p = new URLSearchParams(rangeParams);
    p.set("metric", metric);
    p.set("groupBy", groupBy);
    if (accountId) p.set("accountId", accountId);
    return `/api/advertising/performance?${p.toString()}`;
  }, [rangeParams, metric, groupBy, accountId]);

  const breakdownsUrl = useMemo(() => {
    const p = new URLSearchParams(rangeParams);
    if (accountId) p.set("accountId", accountId);
    return `/api/advertising/breakdowns?${p.toString()}`;
  }, [rangeParams, accountId]);

  const { data, loading, error, reload } = useAdvertisingData(url, { refreshToken });
  const breakdownsQ = useAdvertisingData(breakdownsUrl, { refreshToken });
  const breakdowns = breakdownsQ.data?.breakdowns || {};
  const s = data?.summary || {};
  const currency = data?.account?.currency || "USD";
  const comparison = data?.comparison;

  const delta = (key) => {
    if (!comparison || comparison[key] == null || !s[key]) return null;
    const prev = Number(comparison[key]);
    if (!prev) return null;
    return ((Number(s[key]) - prev) / prev) * 100;
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">Advertising</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">Performance</h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">Track spend, results, and delivery for your assigned ad account.</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <DateRangeControl value={range} from={from} to={to} onChange={({ range: r, from: f, to: t }) => { setRange(r); setFrom(f); setTo(t); }} />
          <RefreshButton loading={loading || breakdownsQ.loading} onClick={() => setRefreshToken((v) => v + 1)} />
        </div>
      </div>

      <Card className="p-3 sm:p-4">
        {accountsQ.error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
            Unable to load assigned ad accounts: {accountsQ.error}
          </div>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="min-w-0">
            <AccountSelector accounts={accounts} value={activeAccountId} onChange={setAccountId} />
          </div>
          {data?.range && (
            <p className="text-[10px] leading-relaxed text-slate-400 sm:text-[11px]">
              Data from <span className="font-medium text-slate-500">{data.range.since}</span> to <span className="font-medium text-slate-500">{data.range.until}</span>
              {data.source === "cache" ? <span className="text-slate-400"> · Cached</span> : ""}
            </p>
          )}
        </div>
      </Card>

      {error && !data && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {breakdownsQ.error && !breakdownsQ.data && (
        <Card><ErrorState message={breakdownsQ.error} onRetry={breakdownsQ.reload} /></Card>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
        <MetricCard label="Spend" value={formatMoney(s.spend, currency)} sub={delta("spend") == null ? "Selected period" : `${delta("spend") > 0 ? "+" : ""}${delta("spend").toFixed(1)}% vs previous`} icon={Wallet} loading={loading && !data} index={0} />
        <MetricCard label="Results" value={formatNumber(s.results)} sub="Website purchases" icon={Target} loading={loading && !data} index={1} />
        <MetricCard label="Cost per result" value={formatMoney(s.cpr, currency)} sub={s.results ? `From ${formatNumber(s.results)} results` : "No results recorded"} icon={Target} loading={loading && !data} index={2} />
        <MetricCard label="Reach" value={formatNumber(s.reach)} sub="Unique people reached" icon={Users} loading={loading && !data} index={3} />
        <MetricCard label="CTR" value={formatPercent(s.ctr)} sub="Link / all clicks" icon={MousePointerClick} loading={loading && !data} index={4} />
        <MetricCard label="CPM" value={formatMoney(s.cpm, currency)} sub="Cost per 1,000 impressions" icon={BarChart3} loading={loading && !data} index={5} />
      </div>

      <Card title="Performance trend" icon={TrendingUp} action={
        <div className="flex flex-wrap items-center gap-2">
          <MetricTabs options={[{ value: "spend", label: "Spend" }, { value: "results", label: "Results" }, { value: "reach", label: "Reach" }, { value: "clicks", label: "Clicks" }, { value: "impressions", label: "Impressions" }]} value={metric} onChange={setMetric} />
          <MetricTabs options={[{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }, { value: "yearly", label: "Yearly" }]} value={groupBy} onChange={setGroupBy} />
        </div>
      }>
        <PerformanceChart points={data?.series?.points || []} metric={metric} loading={loading} />
      </Card>

      <div className="grid gap-3 sm:gap-4 lg:grid-cols-3">
        <Card title="Where it ran" icon={BarChart3}>
          <BreakdownBars rows={breakdowns.whereItRan || []} loading={breakdownsQ.loading} error={breakdownsQ.error} onRetry={breakdownsQ.reload} currency={currency} />
        </Card>
        <Card title="Age" icon={Users}>
          <BreakdownBars rows={breakdowns.age || []} loading={breakdownsQ.loading} error={breakdownsQ.error} onRetry={breakdownsQ.reload} currency={currency} />
        </Card>
        <Card title="Gender" icon={Users}>
          <BreakdownBars rows={breakdowns.gender || []} loading={breakdownsQ.loading} error={breakdownsQ.error} onRetry={breakdownsQ.reload} currency={currency} />
        </Card>
      </div>
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-3">
        <Card title="Device" icon={MousePointerClick}>
          <BreakdownBars rows={breakdowns.device || []} loading={breakdownsQ.loading} error={breakdownsQ.error} onRetry={breakdownsQ.reload} currency={currency} />
        </Card>
        <Card title="Period comparison" icon={TrendingUp} className="lg:col-span-2">
          {loading && !data ? (
            <div className="p-4 sm:p-5">
              <div className="h-20 animate-pulse rounded-lg bg-slate-50" />
            </div>
          ) : comparison ? (
            <div className="grid grid-cols-2 gap-2.5 p-3.5 sm:grid-cols-3 sm:gap-3 sm:p-4 lg:grid-cols-5">
              {[
                ["Spend", formatMoney(comparison.spend, currency)],
                ["Results", formatNumber(comparison.results)],
                ["Reach", formatNumber(comparison.reach)],
                ["CTR", formatPercent(comparison.ctr)],
                ["CPM", formatMoney(comparison.cpm, currency)],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0 rounded-lg border border-slate-100 p-3">
                  <p className="text-[10px] font-medium text-slate-400">Previous · {label}</p>
                  <p className="mt-1 break-words text-[12px] font-semibold tabular-nums text-slate-800 sm:text-[13px]">{value}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="p-4 text-[11px] leading-5 text-slate-400 sm:p-5">Previous-period data is not available for this account and range.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
