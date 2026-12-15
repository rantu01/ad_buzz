"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Wallet, Eye, Users, MousePointerClick, Target, TrendingUp, BarChart3,
} from "lucide-react";
import {
  Card, MetricCard, ErrorState, SkeletonRow, formatMoney, formatNumber, formatPercent,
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
  { loading: () => <div className="space-y-3 p-4"><SkeletonRow count={3} /></div> }
);

export default function AdminPerformancePage() {
  const accountsQ = useAdvertisingData("/api/admin/advertising/accounts?limit=500");
  const accounts = useMemo(() => accountsQ.data?.accounts || [], [accountsQ.data]);
  const [accountId, setAccountId] = useState("");
  const [queryAccount, setQueryAccount] = useState("");
  const [customerUid, setCustomerUid] = useState("all");
  const [range, setRange] = useState("last_30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [metric, setMetric] = useState("spend");
  const [groupBy, setGroupBy] = useState("daily");
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const id = new URLSearchParams(window.location.search).get("accountId");
    if (id) queueMicrotask(() => setQueryAccount(id));
  }, []);

  const visibleAccounts = useMemo(
    () => (customerUid === "all" ? accounts : accounts.filter((a) => a.uid === customerUid)),
    [accounts, customerUid]
  );
  const customers = useMemo(() => [...new Set(accounts.filter((a) => a.uid).map((a) => a.uid))], [accounts]);
  const activeAccountId = accountId || queryAccount || visibleAccounts[0]?.metaAccountId || "";
  const effectiveAccountId = accountId || queryAccount || (customerUid !== "all" ? visibleAccounts[0]?.metaAccountId || "" : "");

  const rangeParams = useMemo(() => {
    const p = new URLSearchParams({ range });
    if (range === "custom") { p.set("from", from); p.set("to", to); }
    return p;
  }, [range, from, to]);

  // Both requests start in the same render; the main one no longer carries
  // the four breakdown datasets (they load from their own endpoint).
  const url = useMemo(() => {
    const p = new URLSearchParams(rangeParams);
    p.set("metric", metric);
    p.set("groupBy", groupBy);
    p.set("breakdown", "0");
    if (effectiveAccountId) p.set("accountId", effectiveAccountId);
    return `/api/admin/advertising/performance?${p.toString()}`;
  }, [rangeParams, metric, groupBy, effectiveAccountId]);
  const breakdownsUrl = useMemo(() => {
    const p = new URLSearchParams(rangeParams);
    if (effectiveAccountId) p.set("accountId", effectiveAccountId);
    return `/api/admin/advertising/breakdowns?${p.toString()}`;
  }, [rangeParams, effectiveAccountId]);

  const { data, loading, error, reload } = useAdvertisingData(url, { refreshToken });
  const breakdownsQ = useAdvertisingData(breakdownsUrl, { refreshToken });
  const s = data?.summary || {};
  const currency = data?.account?.currency || "USD";
  const breakdowns = breakdownsQ.data?.breakdowns || {};
  const showAccountFilter = !accountsQ.loading || Boolean(accountsQ.data);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Performance</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Global Performance Analytics</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateRangeControl value={range} from={from} to={to} onChange={({ range: r, from: f, to: t }) => { setRange(r); setFrom(f); setTo(t); }} />
          <RefreshButton loading={loading || breakdownsQ.loading} onClick={() => setRefreshToken((v) => v + 1)} />
        </div>
      </div>

      {error && !data && <Card><ErrorState message={error} onRetry={reload} /></Card>}

      <Card className="p-3.5">
        {accountsQ.error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
            Unable to load ad accounts: {accountsQ.error}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {showAccountFilter ? (
            <AccountSelector accounts={visibleAccounts} value={activeAccountId} onChange={setAccountId} />
          ) : <div className="h-9 w-64 animate-pulse rounded-lg bg-slate-100" />}
          <select aria-label="Customer filter" value={customerUid} onChange={(e) => { setCustomerUid(e.target.value); setAccountId(""); setQueryAccount(""); }} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
            <option value="all">All customers</option>
            {customers.map((uid) => <option key={uid} value={uid}>{accounts.find((a) => a.uid === uid)?.email || uid}</option>)}
          </select>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <MetricCard label="Total spend" value={formatMoney(s.spend, currency)} sub="Selected range" icon={Wallet} loading={loading && !data} />
        <MetricCard label="Impressions" value={formatNumber(s.impressions)} sub="Ad impressions" icon={Eye} loading={loading && !data} />
        <MetricCard label="Reach" value={formatNumber(s.reach)} sub="Unique people" icon={Users} loading={loading && !data} />
        <MetricCard label="Clicks" value={formatNumber(s.clicks)} sub="All clicks" icon={MousePointerClick} loading={loading && !data} />
        <MetricCard label="CTR" value={formatPercent(s.ctr)} sub="Clicks / impressions" icon={BarChart3} loading={loading && !data} />
        <MetricCard label="CPM" value={formatMoney(s.cpm, currency)} sub="Cost per 1,000" icon={BarChart3} loading={loading && !data} />
        <MetricCard label="CPC" value={formatMoney(s.cpc, currency)} sub="Cost per click" icon={MousePointerClick} loading={loading && !data} />
        <MetricCard label="Results" value={formatNumber(s.results)} sub="Website purchases" icon={Target} loading={loading && !data} />
        <MetricCard label="ROAS" value={s.roas == null ? "—" : `${Number(s.roas).toFixed(2)}x`} sub="Purchase value / spend" icon={TrendingUp} loading={loading && !data} />
        <MetricCard label="Cost per result" value={formatMoney(s.cpr, currency)} sub="Spend / results" icon={Target} loading={loading && !data} />
      </div>

      <Card title="Spending & performance trend" icon={TrendingUp} action={
        <div className="flex flex-wrap items-center gap-2">
          <MetricTabs options={[{ value: "spend", label: "Spend" }, { value: "results", label: "Results" }, { value: "reach", label: "Reach" }, { value: "clicks", label: "Clicks" }, { value: "impressions", label: "Impressions" }]} value={metric} onChange={setMetric} />
          <MetricTabs options={[{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }, { value: "yearly", label: "Yearly" }]} value={groupBy} onChange={setGroupBy} />
        </div>
      }>
        <PerformanceChart points={data?.series?.points || []} metric={metric} loading={loading} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-4">
        <Card title="Platform distribution" icon={BarChart3}><BreakdownBars rows={breakdowns.whereItRan || []} loading={breakdownsQ.loading} error={breakdownsQ.error} onRetry={breakdownsQ.reload} currency={currency} /></Card>
        <Card title="Age distribution" icon={Users}><BreakdownBars rows={breakdowns.age || []} loading={breakdownsQ.loading} error={breakdownsQ.error} onRetry={breakdownsQ.reload} currency={currency} /></Card>
        <Card title="Gender distribution" icon={Users}><BreakdownBars rows={breakdowns.gender || []} loading={breakdownsQ.loading} error={breakdownsQ.error} onRetry={breakdownsQ.reload} currency={currency} /></Card>
        <Card title="Device distribution" icon={MousePointerClick}><BreakdownBars rows={breakdowns.device || []} loading={breakdownsQ.loading} error={breakdownsQ.error} onRetry={breakdownsQ.reload} currency={currency} /></Card>
      </div>
    </div>
  );
}
