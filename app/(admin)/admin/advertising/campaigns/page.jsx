"use client";

import React, { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { Download, BarChart3, Wallet, MousePointerClick, TrendingUp } from "lucide-react";
import {
  Card, MetricCard, ErrorState, EmptyState, Skeleton, SkeletonPage, SkeletonMetric, formatMoney, formatNumber, formatPercent,
} from "@/app/Component/Advertising/ui";
import {
  AccountSelector, DateRangeControl, RefreshButton, SearchInput, MetricTabs,
} from "@/app/Component/Advertising/controls";
import { CampaignTable, toCsv, downloadCsv } from "@/app/Component/Advertising/CampaignTable";
import { useAdvertisingData, useAdvertisingAction, useDebouncedValue } from "@/app/Component/Advertising/useAdvertising";

const COLUMNS = [
  { label: "Campaign", value: (r) => r.name }, { label: "Status", value: (r) => r.status },
  { label: "Objective", value: (r) => r.objective || "" }, { label: "Delivery", value: (r) => r.delivery || "" },
  { label: "Results", value: (r) => r.results }, { label: "Cost Per Result", value: (r) => r.costPerResult },
  { label: "Budget", value: (r) => r.budget }, { label: "Amount Spent", value: (r) => r.amountSpent },
  { label: "Reach", value: (r) => r.reach }, { label: "Impressions", value: (r) => r.impressions },
  { label: "CTR", value: (r) => r.ctr },
];

export default function AdminCampaignsPage() {
  const accountsQ = useAdvertisingData("/api/admin/advertising/accounts?limit=500");
  const accounts = useMemo(() => accountsQ.data?.accounts || [], [accountsQ.data]);
  const [accountId, setAccountId] = useState("");
  const [queryAccount, setQueryAccount] = useState("");
  const activeAccountId = accountId || queryAccount || accounts[0]?.metaAccountId || "";
  const [customerUid, setCustomerUid] = useState("all");
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("campaigns");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [range, setRange] = useState("last_30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [revision, setRevision] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const action = useAdvertisingAction();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const id = new URLSearchParams(window.location.search).get("accountId");
    if (id) queueMicrotask(() => setQueryAccount(id));
  }, []);

  const visibleAccounts = customerUid === "all" ? accounts : accounts.filter((a) => a.uid === customerUid);
  const customerOptions = useMemo(() => {
    const map = new Map();
    accounts.forEach((a) => { if (a.uid) map.set(a.uid, (accountsQ.data?.accounts || []).find((x) => x.uid === a.uid)?.email || a.uid); });
    return [...map.entries()];
  }, [accounts, accountsQ.data]);

  const url = useMemo(() => {
    if (!activeAccountId) return null;
    const p = new URLSearchParams({ accountId: activeAccountId, type, status, search: debouncedSearch, range });
    if (range === "custom") { p.set("from", from); p.set("to", to); }
    if (revision) {
      p.set("refresh", "1");
      p.set("refreshKey", String(revision));
    }
    return `/api/admin/advertising/campaigns?${p.toString()}`;
  }, [activeAccountId, type, status, debouncedSearch, range, from, to, revision]);
  const { data, loading, error, reload } = useAdvertisingData(url);
  const s = data?.summary || {};
  const currency = data?.account?.currency || "USD";

  const handleToggle = async (campaign, next) => {
    const verb = next === "ACTIVE" ? "enable" : "pause";
    const confirm = await Swal.fire({
      title: `${verb.charAt(0).toUpperCase() + verb.slice(1)} campaign?`,
      html: `<p class="text-sm text-slate-600">This will be sent to Meta for “${String(campaign.name || "").replace(/[<>&]/g, "")}”. Only continue if you manage this account.</p>`,
      icon: "question", showCancelButton: true, confirmButtonText: `Yes, ${verb}`, confirmButtonColor: "#F48E2B", reverseButtons: true,
    });
    if (!confirm.isConfirmed) return;
    setBusyId(campaign.id);
    const res = await action("/api/admin/advertising/campaigns/status", {
      body: JSON.stringify({ accountId: activeAccountId, campaignId: campaign.id, status: next }),
    });
    setBusyId(null);
    if (res.ok) { await Swal.fire({ icon: "success", title: "Campaign updated", timer: 1200, showConfirmButton: false }); reload(); }
    else await Swal.fire({ icon: "error", title: "Update failed", text: res.data?.message });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Campaigns</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Campaign Management</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={!data?.campaigns?.length} onClick={() => downloadCsv(`admin-campaigns-${activeAccountId}.csv`, toCsv(data.campaigns, COLUMNS))} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Download size={13} /> Export</button>
          <RefreshButton loading={loading} onClick={() => setRevision((v) => v + 1)} />
        </div>
      </div>

      {error && !data && <Card><ErrorState message={error} onRetry={reload} /></Card>}

      {accountsQ.loading ? (
        <SkeletonPage title metrics={0} cards={0} />
      ) : loading && !data ? (
        <>
          <Card className="p-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <AccountSelector accounts={visibleAccounts} value={activeAccountId} onChange={setAccountId} />
              <select aria-label="Filter by customer" value={customerUid} onChange={(e) => { setCustomerUid(e.target.value); setAccountId(""); setQueryAccount(""); }} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
                <option value="all">All customers</option>
                {customerOptions.map(([uid, email]) => <option key={uid} value={uid}>{email}</option>)}
              </select>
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
          <Card>
            <div className="border-b border-slate-100 px-3 py-3">
              <div className="flex items-center gap-2">
                <Skeleton h="8" w="24" />
                <Skeleton h="8" w="32" />
                <Skeleton h="8" w="40" />
              </div>
            </div>
            <CampaignTable key={activeAccountId} campaigns={[]} loading />
          </Card>
        </>
      ) : (
        <>
          <Card className="p-3.5">
            {accountsQ.error && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
                Unable to load ad accounts: {accountsQ.error}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <AccountSelector accounts={visibleAccounts} value={activeAccountId} onChange={setAccountId} />
              <select aria-label="Filter by customer" value={customerUid} onChange={(e) => { setCustomerUid(e.target.value); setAccountId(""); setQueryAccount(""); }} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
                <option value="all">All customers</option>
                {customerOptions.map(([uid, email]) => <option key={uid} value={uid}>{email}</option>)}
              </select>
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <MetricCard label="Total campaigns" value={formatNumber(s.totalCampaigns)} sub="Selected account" icon={BarChart3} loading={loading && !data} />
            <MetricCard label="Total spend" value={formatMoney(s.totalSpend, currency)} sub="Selected range" icon={Wallet} loading={loading && !data} />
            <MetricCard label="Impressions" value={formatNumber(s.impressions)} sub="All campaigns" icon={MousePointerClick} loading={loading && !data} />
            <MetricCard label="CTR (all)" value={formatPercent(s.ctr)} sub="Clicks / impressions" icon={MousePointerClick} loading={loading && !data} />
            <MetricCard label="ROAS (avg)" value={s.roas == null ? "—" : `${Number(s.roas).toFixed(2)}x`} sub="Purchase value / spend" icon={TrendingUp} loading={loading && !data} />
            <MetricCard label="Credit left" value={s.creditLeft == null ? "—" : formatMoney(s.creditLeft, currency)} sub="Where reliable data exists" icon={Wallet} loading={loading && !data} />
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-3 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <MetricTabs options={[{ value: "campaigns", label: "Campaigns" }, { value: "adsets", label: "Ad Sets" }, { value: "ads", label: "Ads" }]} value={type} onChange={(v) => { setType(v); setRevision((r) => r + 1); }} />
                <select aria-label="Status filter" value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
                  <option value="all">All statuses</option><option value="ACTIVE">Active</option><option value="PAUSED">Paused</option><option value="ARCHIVED">Archived</option>
                </select>
                <DateRangeControl value={range} from={from} to={to} compact onChange={({ range: r, from: f, to: t }) => { setRange(r); setFrom(f); setTo(t); }} />
              </div>
              <div className="w-44 sm:w-56"><SearchInput value={search} onChange={setSearch} placeholder="Search campaigns or ID" /></div>
            </div>
            {!activeAccountId ? <ErrorState message="Select an ad account to load campaigns." onRetry={accountsQ.reload} /> : (
              <CampaignTable key={activeAccountId} campaigns={loading && data ? data.campaigns : (data?.campaigns || [])} loading={loading && !data} error={error} currency={currency} onToggle={handleToggle} busyId={busyId} canToggle={type === "campaigns"} onRetry={reload} />
            )}
          </Card>
        </>
      )}
    </div>
  );
}
