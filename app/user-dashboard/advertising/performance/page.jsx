"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Wallet, Target, Users, MousePointerClick, TrendingUp, BarChart3 } from "lucide-react";
import {
  Card, MetricCard, ErrorState, Skeleton, SkeletonPage, SkeletonMetric, SkeletonRow, SkeletonLine, formatMoney, formatNumber, formatPercent,
} from "@/app/Component/Advertising/ui";
import {
  AccountSelector, DateRangeControl, RefreshButton, MetricTabs,
} from "@/app/Component/Advertising/controls";
import { useAdvertisingData } from "@/app/Component/Advertising/useAdvertising";

const PerformanceChart = dynamic(
  () => import("@/app/Component/Advertising/charts").then((module) => module.PerformanceChart),
  { loading: () => <div className="h-[260px] w-full animate-pulse rounded bg-slate-50" /> }
);
const BreakdownBars = dynamic(
  () => import("@/app/Component/Advertising/charts").then((module) => module.BreakdownBars),
  { loading: () => <div className="space-y-3 p-4"><SkeletonRow count={3} /></div> }
);

export default function CustomerPerformancePage() {
  const accountsQ = useAdvertisingData("/api/advertising/accounts");
  const accounts = useMemo(() => accountsQ.data?.accounts || [], [accountsQ.data]);
  const [accountId, setAccountId] = useState("");
  const activeAccountId = accountId || accounts[0]?.metaAccountId || "";
  const [range, setRange] = useState("last_30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [metric, setMetric] = useState("spend");
  const [groupBy, setGroupBy] = useState("daily");
  const [revision, setRevision] = useState(0);

  const url = useMemo(() => {
    if (!activeAccountId) return null;
    const p = new URLSearchParams({ accountId: activeAccountId, range, metric, groupBy });
    if (range === "custom") { p.set("from", from); p.set("to", to); }
    p.set("breakdown", "0");
    if (revision) {
      p.set("refresh", "1");
      p.set("refreshKey", String(revision));
    }
    return `/api/advertising/performance?${p.toString()}`;
  }, [activeAccountId, range, from, to, metric, groupBy, revision]);

  const { data, loading, error, reload } = useAdvertisingData(url);
  const breakdownsUrl = useMemo(() => {
    if (!activeAccountId) return null;
    const p = new URLSearchParams({ accountId: activeAccountId, range });
    if (range === "custom") { p.set("from", from); p.set("to", to); }
    if (revision) {
      p.set("refresh", "1");
      p.set("refreshKey", String(revision));
    }
    return `/api/advertising/breakdowns?${p.toString()}`;
  }, [activeAccountId, range, from, to, revision]);
  const breakdownsQ = useAdvertisingData(breakdownsUrl);
  const breakdowns = breakdownsQ.data?.breakdowns;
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Performance</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Advertising Performance</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateRangeControl value={range} from={from} to={to} onChange={({ range: r, from: f, to: t }) => { setRange(r); setFrom(f); setTo(t); }} />
          <RefreshButton loading={loading} onClick={() => setRevision((v) => v + 1)} />
        </div>
      </div>

      <Card className="p-3.5">
        {accountsQ.error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
            Unable to load assigned ad accounts: {accountsQ.error}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <AccountSelector accounts={accounts} value={activeAccountId} onChange={setAccountId} />
          {data?.range && <span className="text-[10px] text-slate-400">Data from {data.range.since} to {data.range.until}{data.source === "cache" ? " · cached" : ""}</span>}
        </div>
      </Card>

      {error && !data && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {breakdownsQ.error && !breakdownsQ.data && (
        <Card><ErrorState message={breakdownsQ.error} onRetry={breakdownsQ.reload} /></Card>
      )}

      {accountsQ.loading ? (
        <SkeletonPage title metrics={0} cards={0} />
      ) : loading && !data ? (
        <>
          <Card className="p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <AccountSelector accounts={accounts} value={activeAccountId} onChange={setAccountId} />
              <Skeleton h="8" w="32" />
            </div>
          </Card>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <SkeletonMetric index={0} />
            <SkeletonMetric index={1} />
            <SkeletonMetric index={2} />
            <SkeletonMetric index={3} />
            <SkeletonMetric index={4} />
            <SkeletonMetric index={5} />
          </div>
          <Card title="Performance trend" icon={TrendingUp} action={
            <div className="flex flex-wrap items-center gap-2">
              <MetricTabs options={[{ value: "spend", label: "Spend" }, { value: "results", label: "Results" }, { value: "reach", label: "Reach" }, { value: "clicks", label: "Clicks" }, { value: "impressions", label: "Impressions" }]} value={metric} onChange={setMetric} />
              <MetricTabs options={[{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }, { value: "yearly", label: "Yearly" }]} value={groupBy} onChange={setGroupBy} />
            </div>
          }>
            <div className="h-64 animate-pulse rounded bg-slate-100" />
          </Card>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Where it ran" icon={BarChart3}><SkeletonRow count={3} /></Card>
            <Card title="Age" icon={Users}><SkeletonRow count={3} /></Card>
            <Card title="Gender" icon={Users}><SkeletonRow count={3} /></Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Device" icon={MousePointerClick}><SkeletonRow count={3} /></Card>
            <Card title="Period comparison" icon={TrendingUp} className="lg:col-span-2"><SkeletonLine count={2} /></Card>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <MetricCard label="Spend" value={formatMoney(s.spend, currency)} sub={delta("spend") == null ? "Selected period" : `${delta("spend") > 0 ? "+" : ""}${delta("spend").toFixed(1)}% vs previous`} icon={Wallet} loading={loading && !data} />
            <MetricCard label="Results" value={formatNumber(s.results)} sub="Website purchases" icon={Target} loading={loading && !data} />
            <MetricCard label="Cost per result" value={formatMoney(s.cpr, currency)} sub={s.results ? `From ${formatNumber(s.results)} results` : "No results recorded"} icon={Target} loading={loading && !data} />
            <MetricCard label="Reach" value={formatNumber(s.reach)} sub="Unique people reached" icon={Users} loading={loading && !data} />
            <MetricCard label="CTR" value={formatPercent(s.ctr)} sub="Link / all clicks" icon={MousePointerClick} loading={loading && !data} />
            <MetricCard label="CPM" value={formatMoney(s.cpm, currency)} sub="Cost per 1,000 impressions" icon={BarChart3} loading={loading && !data} />
          </div>

          <Card title="Performance trend" icon={TrendingUp} action={
            <div className="flex flex-wrap items-center gap-2">
              <MetricTabs options={[{ value: "spend", label: "Spend" }, { value: "results", label: "Results" }, { value: "reach", label: "Reach" }, { value: "clicks", label: "Clicks" }, { value: "impressions", label: "Impressions" }]} value={metric} onChange={setMetric} />
              <MetricTabs options={[{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }, { value: "yearly", label: "Yearly" }]} value={groupBy} onChange={setGroupBy} />
            </div>
          }>
            <PerformanceChart points={data?.series?.points || []} metric={metric} loading={loading} />
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Where it ran" icon={BarChart3}>
              <BreakdownBars rows={breakdowns?.whereItRan || []} loading={loading || breakdownsQ.loading} currency={currency} />
            </Card>
            <Card title="Age" icon={Users}>
              <BreakdownBars rows={breakdowns?.age || []} loading={loading || breakdownsQ.loading} currency={currency} />
            </Card>
            <Card title="Gender" icon={Users}>
              <BreakdownBars rows={breakdowns?.gender || []} loading={loading || breakdownsQ.loading} currency={currency} />
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Device" icon={MousePointerClick}>
              <BreakdownBars rows={breakdowns?.device || []} loading={loading || breakdownsQ.loading} currency={currency} />
            </Card>
            <Card title="Period comparison" icon={TrendingUp} className="lg:col-span-2">
              {comparison ? (
                <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-5">
                  {[
                    ["Spend", formatMoney(comparison.spend, currency)],
                    ["Results", formatNumber(comparison.results)],
                    ["Reach", formatNumber(comparison.reach)],
                    ["CTR", formatPercent(comparison.ctr)],
                    ["CPM", formatMoney(comparison.cpm, currency)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg border border-slate-100 p-3">
                      <p className="text-[10px] text-slate-400">Previous · {label}</p>
                      <p className="mt-1 text-[12px] font-semibold text-slate-800">{value}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="p-5 text-[11px] text-slate-400">Previous-period data is not available for this account and range.</p>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
