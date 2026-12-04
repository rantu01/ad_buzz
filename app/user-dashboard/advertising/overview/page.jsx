"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Wallet, Megaphone, ClipboardList, BarChart3, ShieldCheck, AlertTriangle,
  ArrowUpRight, ChevronRight, Plus, RefreshCw,
} from "lucide-react";
import {
  Card, MetricCard, StatusPill, EmptyState, ErrorState, SkeletonRow, formatMoney,
  formatNumber, formatDate,
} from "@/app/Component/Advertising/ui";
import { DateRangeControl, RefreshButton } from "@/app/Component/Advertising/controls";
import { useAdvertisingData } from "@/app/Component/Advertising/useAdvertising";

export default function AdvertisingOverviewPage() {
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
    const params = new URLSearchParams({ range: committed.range, section: "summary" });
    if (committed.range === "custom") { params.set("from", committed.from); params.set("to", committed.to); }
    return `/api/advertising/overview?${params.toString()}`;
  }, [committed]);

  const fullUrl = useMemo(() => {
    const params = new URLSearchParams({ range: committed.range });
    if (committed.range === "custom") { params.set("from", committed.from); params.set("to", committed.to); }
    return `/api/advertising/overview?${params.toString()}`;
  }, [committed]);

  const summaryQ = useAdvertisingData(summaryUrl, { refreshToken, keepPreviousData: true });
  const fullQ = useAdvertisingData(fullUrl, { enabled: Boolean(summaryQ.data?.partial) });
  const fullData = summaryQ.data?.partial ? fullQ.data : null;
  const data = fullData || summaryQ.data;
  const s = { ...(summaryQ.data?.summary || {}) };
  if (fullData?.summary) {
    for (const [k, v] of Object.entries(fullData.summary)) if (v != null) s[k] = v;
  }
  const loading = summaryQ.loading || fullQ.loading;
  const error = summaryQ.error || fullQ.error;
  const reload = () => { summaryQ.reload(); if (summaryQ.data?.partial) fullQ.reload(); };
  const initialLoading = summaryQ.loading && !summaryQ.data;
  const detailsLoading = initialLoading || Boolean(summaryQ.data?.partial && fullQ.loading && !fullQ.data);
  const currency = data?.accounts?.[0]?.currency || "USD";

  const quickActions = [
    { label: "Top Up", icon: Wallet, href: "/user-dashboard/ad-account", note: "Add funds to a connected account" },
    { label: "Ad Accounts", icon: Megaphone, href: "/user-dashboard/ad-account", note: "View assigned accounts" },
    { label: "Account Requests", icon: ClipboardList, href: "/user-dashboard/ad-account-request", note: `${s.pendingRequests ?? 0} pending` },
    { label: "Performance", icon: BarChart3, href: "/user-dashboard/advertising/performance", note: "Spend, reach and results" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Overview</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Advertising Overview</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateRangeControl value={range} from={from} to={to} onChange={handleRangeChange} />
          <RefreshButton loading={loading} onClick={() => setRefreshToken((v) => v + 1)} />
        </div>
      </div>

      {error && !data && <Card><ErrorState message={error} onRetry={reload} /></Card>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <MetricCard label="Ad accounts" value={formatNumber(s.adAccounts)} sub={`${s.activeAccounts ?? 0} active accounts`} icon={Megaphone} loading={initialLoading} index={0} />
        <MetricCard label="Active accounts" value={formatNumber(s.activeAccounts)} sub="Currently active" icon={ShieldCheck} loading={initialLoading} index={1} />
        <MetricCard label="Spend" value={s.spend == null ? "—" : formatMoney(s.spend, currency)} sub={data?.range ? `${data.range.since} – ${data.range.until}` : "Selected date range"} icon={Wallet} loading={detailsLoading} index={2} />
        <MetricCard label="Credit" value={s.credit == null ? "—" : formatMoney(s.credit, currency)} sub={s.credit == null ? `Available where supported (${s.creditSupported ?? 0} accounts)` : `Across ${s.creditSupported ?? 0} supported accounts`} icon={Wallet} loading={initialLoading} index={3} />
        <MetricCard label="Pending requests" value={formatNumber(s.pendingRequests)} sub={`${s.pendingRequests ?? 0} pending`} icon={ClipboardList} tone="warning" loading={initialLoading} index={4} />
        <MetricCard label="Needs attention" value={formatNumber(s.needsAttention)} sub={`${s.needsAttention ? "Action recommended" : "All good"}`} icon={AlertTriangle} tone={s.needsAttention ? "danger" : "default"} loading={initialLoading} index={5} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {quickActions.map((a, i) => (
          <Link key={a.label} href={a.href} className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-orange-200 hover:shadow-md">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600"><a.icon size={16} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-semibold text-slate-800">{a.label}</span>
              <span className="block truncate text-[10px] text-slate-400">{a.note}</span>
            </span>
            <ArrowUpRight size={14} className="text-slate-300 transition group-hover:text-orange-500" />
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Needs attention" icon={AlertTriangle} action={<span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{data?.needsAttention?.length ?? 0}</span>}>
          {initialLoading ? <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-slate-50" />)}</div> : null}
          {data && !data.needsAttention?.length && <EmptyState compact icon={ShieldCheck} title="All good — nothing needs your attention" message="No disabled accounts, payment issues, spending limits or delivery problems were reported by Meta." />}
          {data?.needsAttention?.length > 0 && (
            <div className="divide-y divide-slate-100">
              {data.needsAttention.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-medium text-slate-800">{item.name}</p>
                    <p className="truncate text-[10px] text-slate-500">{item.reason || "Requires attention"}</p>
                    <p className="mt-0.5 text-[9px] text-slate-400">ID {String(item.metaAccountId || "").replace(/^act_/, "")}</p>
                  </div>
                  <StatusPill status={item.health === "at-risk" ? "At Risk" : "Warning"} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Platforms" icon={Megaphone} action={<span className="text-[10px] text-slate-400">Meta only</span>}>
          {detailsLoading ? <SkeletonRow count={4} /> : (
          <div className="divide-y divide-slate-100">
            {(data?.platforms || []).map((p) => (
              <div key={p.key} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className={`h-2 w-2 rounded-full ${p.connected ? "bg-orange-500" : "bg-slate-200"}`} />
                  <span className="text-[11px] font-medium capitalize text-slate-700">{p.key.replace(/_/g, " ")}</span>
                  {!p.connected && <span className="text-[9px] text-slate-400">Not connected</span>}
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-semibold text-slate-800">{p.connected ? formatMoney(p.spend, currency) : "—"}</p>
                  <p className="text-[9px] text-slate-400">{p.connected ? `${p.pct.toFixed(1)}% of spend` : "No spend"}</p>
                </div>
              </div>
            ))}
            {!data?.platforms?.length && <EmptyState compact title="No platform data" />}
          </div>
          )}
        </Card>

        <Card title="Ad accounts" icon={Megaphone} action={<Link href="/user-dashboard/ad-account" className="flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-orange-600">View all <ChevronRight size={12} /></Link>}>
          {initialLoading ? <div className="space-y-3 p-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-slate-50" />)}</div> : null}
          {data && !data.accounts?.length && <EmptyState compact icon={Megaphone} title="No connected accounts" message="No Meta ad accounts are assigned to you yet. Request one from Account Requests." />}
          {data?.accounts?.length > 0 && (
            <div className="divide-y divide-slate-100">
              {data.accounts.slice(0, 5).map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="h-7 w-7 shrink-0 rounded-lg bg-blue-50 text-center text-[10px] font-bold leading-7 text-blue-600">M</span>
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-medium text-slate-800">{a.name}</p>
                      <p className="truncate text-[9px] text-slate-400">ID {String(a.metaAccountId || "").replace(/^act_/, "")} · {a.creditStatus === "available" ? `${formatMoney(a.credit, a.currency)} credit` : "Credit unavailable"}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[11px] font-semibold text-slate-800">{a.spend == null ? "—" : formatMoney(a.spend, a.currency)}</p>
                    <StatusPill status={a.status} health={a.health} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Recent top-ups" icon={Wallet} action={<Link href="/user-dashboard/Payment-History" className="text-[10px] font-medium text-slate-500 hover:text-orange-600">View all</Link>}>
          {initialLoading && <SkeletonRow count={3} />}
          {data && !data.recentTopUps?.length && <EmptyState compact icon={Wallet} title="No recent top-ups" message="Your wallet top-ups to ad accounts will appear here." />}
          {data?.recentTopUps?.length > 0 && (
            <div className="divide-y divide-slate-100">
              {data.recentTopUps.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-800">{formatMoney(t.amount, currency)}</p>
                    <p className="truncate text-[9px] text-slate-400">{t.account}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <StatusPill status={t.status} />
                    <p className="mt-1 text-[9px] text-slate-400">{formatDate(t.date)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Requests" icon={ClipboardList} action={<Link href="/user-dashboard/ad-account-request" className="text-[10px] font-medium text-slate-500 hover:text-orange-600">View all</Link>}>
          <div className="space-y-2 px-4 py-3">
            {[
              ["New Ad Accounts", "new"],
              ["Name Changes", "name_change"],
              ["BM Access", "bm_access"],
            ].map(([label, key]) => {
              // The existing request module only tracks new ad-account
              // requests. Name change / BM access counts stay at zero rather
              // than being invented or misread from another field.
              const count = key === "new" ? (data?.requestCounts?.pending ?? 0) : 0;
              return (
                <div key={label} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
                  <span className="text-[11px] text-slate-600">{label}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${count ? "bg-amber-50 text-amber-700" : "bg-slate-50 text-slate-400"}`}>{count} pending</span>
                </div>
              );
            })}
            {data?.requestCounts && (
              <p className="pt-1 text-[10px] text-slate-400">Total pending across all request types: {data.requestCounts.pending}</p>
            )}
            {!data && <p className="py-6 text-center text-[11px] text-slate-400">Loading requests…</p>}
          </div>
        </Card>

        <Card title="Account health" icon={ShieldCheck} action={<span className="text-[10px] text-slate-400">From Meta status</span>}>
          <div className="space-y-3 px-4 py-4">
            {[
              ["Healthy", data?.accountHealth?.healthy ?? 0, "bg-emerald-500"],
              ["Warning", data?.accountHealth?.warning ?? 0, "bg-amber-500"],
              ["At Risk", data?.accountHealth?.atRisk ?? 0, "bg-red-500"],
            ].map(([label, count, color]) => (
              <div key={label}>
                <div className="mb-1 flex justify-between text-[10px]"><span className="font-medium text-slate-600">{label}</span><span className="text-slate-500">{count} accounts</span></div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(0, Math.min(100, (count / Math.max(1, s.adAccounts || 0)) * 100))}%` }} />
                </div>
              </div>
            ))}
            {data?.lastSyncAt && <p className="pt-2 text-[9px] text-slate-400">Last successful Meta sync: {formatDate(data.lastSyncAt, true)}</p>}
          </div>
        </Card>
      </div>
  </div>
  );
}
