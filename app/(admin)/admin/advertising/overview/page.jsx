"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Megaphone, ShieldCheck, BarChart3, Wallet, ClipboardList, AlertTriangle,
  Activity, ChevronRight,
} from "lucide-react";
import {
  Card, MetricCard, EmptyState, ErrorState, StatusPill, SkeletonRow, formatMoney,
  formatNumber, formatDate,
} from "@/app/Component/Advertising/ui";
import { DateRangeControl, RefreshButton } from "@/app/Component/Advertising/controls";
import { useAdvertisingData } from "@/app/Component/Advertising/useAdvertising";

export default function AdminAdvertisingOverview() {
  const [range, setRange] = useState("last_30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [committed, setCommitted] = useState({ range: "last_30d", from: "", to: "" });
  const [refreshToken, setRefreshToken] = useState(0);

  const handleRangeChange = ({ range: r, from: f, to: t }) => {
    setRange(r);
    if (f !== undefined) setFrom(f);
    if (t !== undefined) setTo(t);
    const nextFrom = f !== undefined ? f : from;
    const nextTo = t !== undefined ? t : to;
    if (r !== "custom" || (nextFrom && nextTo && nextFrom <= nextTo)) {
      setCommitted({ range: r, from: nextFrom, to: nextTo });
    }
  };

  const summaryUrl = useMemo(() => {
    const p = new URLSearchParams({ range: committed.range, section: "summary" });
    if (committed.range === "custom") { p.set("from", committed.from); p.set("to", committed.to); }
    return `/api/admin/advertising/overview?${p.toString()}`;
  }, [committed]);
  const fullUrl = useMemo(() => {
    const p = new URLSearchParams({ range: committed.range });
    if (committed.range === "custom") { p.set("from", committed.from); p.set("to", committed.to); }
    return `/api/admin/advertising/overview?${p.toString()}`;
  }, [committed]);

  const summaryQ = useAdvertisingData(summaryUrl, { refreshToken, keepPreviousData: true });
  const fullQ = useAdvertisingData(fullUrl, { enabled: Boolean(summaryQ.data?.partial) });
  const fullData = summaryQ.data?.partial ? fullQ.data : null;
  const s = { ...(summaryQ.data?.summary || {}) };
  if (fullData?.summary) {
    for (const [key, value] of Object.entries(fullData.summary)) if (value != null) s[key] = value;
  }
  const data = fullData || summaryQ.data;
  const detailsLoading = (summaryQ.loading && !summaryQ.data)
    || Boolean(summaryQ.data?.partial && fullQ.loading && !fullQ.data);
  const initialLoading = summaryQ.loading && !summaryQ.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Overview</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Global Advertising Overview</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateRangeControl value={range} from={from} to={to} onChange={handleRangeChange} />
          <RefreshButton loading={summaryQ.loading || fullQ.loading} onClick={() => setRefreshToken((v) => v + 1)} />
        </div>
      </div>

      {summaryQ.error && !summaryQ.data && <Card><ErrorState message={summaryQ.error} onRetry={summaryQ.reload} /></Card>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <MetricCard label="Connected ad accounts" value={formatNumber(s.totalAccounts)} sub="Across all customers" icon={Megaphone} loading={initialLoading} />
        <MetricCard label="Active accounts" value={formatNumber(s.activeAccounts)} sub="Meta status active" icon={ShieldCheck} loading={initialLoading} />
        <MetricCard
          label="Total campaigns"
          value={s.totalCampaigns == null ? "—" : formatNumber(s.totalCampaigns)}
          sub={s.campaignAccountsQueried ? `Across ${s.campaignAccountsQueried - (s.campaignAccountsUnavailable || 0)} of ${s.campaignAccountsQueried} queried accounts` : "Per selected accounts"}
          icon={BarChart3}
          loading={detailsLoading}
        />
        <MetricCard label="Total ad spend" value={s.totalSpend == null ? "—" : formatMoney(s.totalSpend)} sub={data?.range ? `${data.range.since} – ${data.range.until}` : "Selected range"} icon={Wallet} loading={detailsLoading} />
        <MetricCard label="Pending ad requests" value={formatNumber(s.pendingRequests)} sub="Awaiting review" icon={ClipboardList} tone="warning" loading={initialLoading} />
        <MetricCard label="Needs attention" value={formatNumber(s.needsAttention)} sub="Accounts with issues" icon={AlertTriangle} tone={s.needsAttention ? "danger" : "default"} loading={initialLoading} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Platform breakdown" icon={BarChart3}>
          {detailsLoading ? <SkeletonRow count={4} /> : fullQ.error && !fullQ.data ? (
            <ErrorState message={fullQ.error} onRetry={fullQ.reload} />
          ) : summaryQ.error && !data ? (
            <ErrorState message={summaryQ.error} onRetry={summaryQ.reload} />
          ) : data?.platforms?.length ? (
            <div className="divide-y divide-slate-100">
              {data.platforms.map((p) => (
                <div key={p.key} className="flex items-center justify-between px-4 py-2.5 text-[11px]">
                  <span className="capitalize text-slate-600">{p.key.replace(/_/g, " ")}</span>
                  <span className="font-medium text-slate-800">{formatMoney(p.spend)} <span className="text-[9px] text-slate-400">· {p.pct.toFixed(1)}%</span></span>
                </div>
              ))}
            </div>
          ) : <EmptyState compact title="No platform data" message="Meta returned no placement spend for this period." />}
        </Card>

        <Card title="Account health" icon={ShieldCheck}>
          <div className="space-y-3 px-4 py-4">
            {[
              ["Healthy", data?.health?.healthy ?? 0, "bg-emerald-500"],
              ["Warning", data?.health?.warning ?? 0, "bg-amber-500"],
              ["At Risk", data?.health?.atRisk ?? 0, "bg-red-500"],
            ].map(([label, count, color]) => (
              <div key={label}>
                <div className="mb-1 flex justify-between text-[10px]"><span className="font-medium text-slate-600">{label}</span><span className="text-slate-500">{count}</span></div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, (count / Math.max(1, s.totalAccounts || 0)) * 100)}%` }} /></div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Recent sync activity" icon={Activity} action={<Link href="/admin/advertising/sync-logs" className="flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-orange-600">All logs <ChevronRight size={12} /></Link>}>
          {data?.recentActivity?.length ? (
            <div className="divide-y divide-slate-100">
              {data.recentActivity.slice(0, 5).map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium capitalize text-slate-700">{l.type.replace(/_/g, " ")}</p>
                    <p className="truncate text-[9px] text-slate-400">{l.scope} · {formatDate(l.createdAt, true)}</p>
                  </div>
                  <StatusPill status={l.status} />
                </div>
              ))}
            </div>
          ) : <EmptyState compact icon={Activity} title="No sync activity yet" message="Meta fetch and campaign actions will be logged here." />}
          {data?.lastSyncAt && <p className="border-t border-slate-100 px-4 py-2 text-[9px] text-slate-400">Last successful sync: {formatDate(data.lastSyncAt, true)}</p>}
        </Card>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link href="/admin/advertising/accounts" className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[11px] font-medium text-slate-600 hover:border-orange-200">Manage ad accounts</Link>
        <Link href="/admin/advertising/assignments" className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[11px] font-medium text-slate-600 hover:border-orange-200">Account assignments</Link>
        <Link href="/admin/advertising/integration" className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-[11px] font-medium text-slate-600 hover:border-orange-200">Meta integration status</Link>
      </div>
    </div>
  );
}
