"use client";

import React, { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { Download, BarChart3, Wallet, MousePointerClick, TrendingUp } from "lucide-react";
import {
  Card, MetricCard, ErrorState, EmptyState, Skeleton, SkeletonMetric, formatMoney, formatNumber, formatPercent,
} from "@/app/Component/Advertising/ui";
import {
  AccountSelector, DateRangeControl, RefreshButton, SearchInput, MetricTabs,
} from "@/app/Component/Advertising/controls";
import { CampaignTable, toCsv, downloadCsv } from "@/app/Component/Advertising/CampaignTable";
import { useAdvertisingData, useAdvertisingAction, useDebouncedValue } from "@/app/Component/Advertising/useAdvertising";
import CreativePreviewModal from "@/app/Component/Advertising/CreativePreviewModal";

const COLUMNS = [
  { label: "Campaign", value: (r) => r.name }, { label: "Status", value: (r) => r.status },
  { label: "Objective", value: (r) => r.objective || "" }, { label: "Delivery", value: (r) => r.delivery || "" },
  { label: "Results", value: (r) => r.results }, { label: "Cost Per Result", value: (r) => r.costPerResult },
  { label: "Budget", value: (r) => r.budget }, { label: "Amount Spent", value: (r) => r.amountSpent },
  { label: "Reach", value: (r) => r.reach }, { label: "Impressions", value: (r) => r.impressions },
  { label: "CTR", value: (r) => r.ctr },
];

export default function AdminCampaignsPage() {
  // Compact, projected account list. The campaigns request does not wait for
  // it: with no explicit accountId the service resolves the first accessible
  // account on the server, so both requests start in the same render.
  const accountsQ = useAdvertisingData("/api/admin/advertising/accounts?limit=500");
  const accounts = useMemo(() => accountsQ.data?.accounts || [], [accountsQ.data]);
  const [accountId, setAccountId] = useState("");
  const [queryAccount, setQueryAccount] = useState("");
  const [customerUid, setCustomerUid] = useState("all");
  const visibleAccounts = useMemo(
    () => (customerUid === "all" ? accounts : accounts.filter((a) => a.uid === customerUid)),
    [accounts, customerUid]
  );
  const activeAccountId = accountId || queryAccount || visibleAccounts[0]?.metaAccountId || "";
  // When a customer filter is active the server must not fall back to the
  // global first account; pin the first account of the filtered list.
  const effectiveAccountId = accountId || queryAccount || (customerUid !== "all" ? visibleAccounts[0]?.metaAccountId || "" : "");

  const [status, setStatus] = useState("all");
  const [type, setType] = useState("campaigns");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [range, setRange] = useState("last_30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [selectedAd, setSelectedAd] = useState(null);
  const action = useAdvertisingAction();

  // Cursor stack: one Meta page is fetched at a time, and the cursor is only
  // kept in React state (Meta cursors are short-lived and must not be stored).
  const [cursors, setCursors] = useState([""]);
  const cursor = cursors[cursors.length - 1];

  useEffect(() => {
    if (typeof window === "undefined") return;
    const id = new URLSearchParams(window.location.search).get("accountId");
    if (id) queueMicrotask(() => setQueryAccount(id));
  }, []);

  // Any filter change invalidates the cursor chain. Reset in the handlers
  // (rather than an effect) so React never renders a stale cursor with new
  // filters and no cascading state update is scheduled from an effect.
  const resetPaging = () => setCursors([""]);

  const customerOptions = useMemo(() => {
    const map = new Map();
    for (const a of accounts) if (a.uid) map.set(a.uid, a.email || a.uid);
    return [...map.entries()];
  }, [accounts]);

  const url = useMemo(() => {
    const p = new URLSearchParams({ type, status, search: debouncedSearch, range, limit: "25", page: String(cursors.length) });
    if (range === "custom") { p.set("from", from); p.set("to", to); }
    if (cursor) p.set("after", cursor);
    if (effectiveAccountId) p.set("accountId", effectiveAccountId);
    return `/api/admin/advertising/campaigns?${p.toString()}`;
  }, [effectiveAccountId, type, status, debouncedSearch, range, from, to, cursor, cursors.length]);
  const { data, loading, error, reload } = useAdvertisingData(url, { refreshToken });
  const s = data?.summary || {};
  const currency = data?.account?.currency || "USD";
  const pagination = data?.pagination || null;
  const loadingMore = loading && Boolean(data);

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

  const filterBar = (
    <Card className="p-3.5">
      {accountsQ.error && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
          Unable to load ad accounts: {accountsQ.error}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {accountsQ.loading && !accountsQ.data ? <Skeleton h="9" w="64" /> : (
          <AccountSelector accounts={visibleAccounts} value={activeAccountId} onChange={(v) => { setAccountId(v); setSelectedAd(null); resetPaging(); }} />
        )}
        <select aria-label="Filter by customer" value={customerUid} onChange={(e) => { setCustomerUid(e.target.value); setAccountId(""); setQueryAccount(""); setSelectedAd(null); resetPaging(); }} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
          <option value="all">All customers</option>
          {customerOptions.map(([uid, email]) => <option key={uid} value={uid}>{email}</option>)}
        </select>
      </div>
    </Card>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Campaigns</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Campaign Management</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={!data?.campaigns?.length} onClick={() => downloadCsv(`admin-campaigns-${activeAccountId}.csv`, toCsv(data.campaigns, COLUMNS))} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Download size={13} /> Export</button>
          <RefreshButton loading={loading} onClick={() => setRefreshToken((v) => v + 1)} />
        </div>
      </div>

      {error && !data && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {filterBar}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {loading && !data ? (
          Array.from({ length: 6 }, (_, i) => <SkeletonMetric key={i} index={i} />)
        ) : (
          <>
            <MetricCard label="Total campaigns" value={formatNumber(s.totalCampaigns)} sub="Selected account" icon={BarChart3} />
            <MetricCard label="Total spend" value={formatMoney(s.totalSpend, currency)} sub="Selected range" icon={Wallet} />
            <MetricCard label="Impressions" value={formatNumber(s.impressions)} sub="All campaigns" icon={MousePointerClick} />
            <MetricCard label="CTR (all)" value={formatPercent(s.ctr)} sub="Clicks / impressions" icon={MousePointerClick} />
            <MetricCard label="ROAS (avg)" value={s.roas == null ? "—" : `${Number(s.roas).toFixed(2)}x`} sub="Purchase value / spend" icon={TrendingUp} />
            <MetricCard label="Credit left" value={s.creditLeft == null ? "—" : formatMoney(s.creditLeft, currency)} sub="Where reliable data exists" icon={Wallet} />
          </>
        )}
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-3 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <MetricTabs options={[{ value: "campaigns", label: "Campaigns" }, { value: "adsets", label: "Ad Sets" }, { value: "ads", label: "Ads" }]} value={type} onChange={(v) => { setType(v); if (v !== "ads") setSelectedAd(null); resetPaging(); }} />
            <select aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); resetPaging(); }} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
              <option value="all">All statuses</option><option value="ACTIVE">Active</option><option value="PAUSED">Paused</option><option value="ARCHIVED">Archived</option>
            </select>
            <DateRangeControl value={range} from={from} to={to} compact onChange={({ range: r, from: f, to: t }) => { setRange(r); setFrom(f); setTo(t); resetPaging(); }} />
          </div>
          <div className="w-44 sm:w-56"><SearchInput value={search} onChange={(v) => { setSearch(v); resetPaging(); }} placeholder={`Search ${type === "ads" ? "ads" : type === "adsets" ? "ad sets" : "campaigns"} or ID`} /></div>
        </div>
        {!activeAccountId && !accountsQ.loading ? <EmptyState title="No ad account" message="No ad account is available for this view." /> : (
          <CampaignTable
            key={`${type}:${status}:${debouncedSearch}:${range}:${cursor}:${cursors.length}`}
            campaigns={data?.campaigns || []}
            loading={loading && !data}
            loadingMore={loadingMore}
            error={error}
            currency={currency}
            onToggle={handleToggle}
            busyId={busyId}
            canToggle={type === "campaigns"}
            onPreview={type === "ads" ? setSelectedAd : undefined}
            entityLabel={type === "ads" ? "ads" : type === "adsets" ? "ad sets" : "campaigns"}
            emptyTitle={type === "ads" ? "No ads found" : type === "adsets" ? "No ad sets found" : "No campaigns found"}
            emptyMessage={`This ad account has no ${type === "ads" ? "ads" : type === "adsets" ? "ad sets" : "campaigns"} for the selected filters.`}
            onRetry={reload}
            pagination={pagination ? {
              page: pagination.page,
              total: pagination.total,
              hasMore: pagination.hasMore,
              hasPrevious: cursors.length > 1,
            } : null}
            onNext={() => { if (data?.pagination?.nextCursor) setCursors((c) => [...c, data.pagination.nextCursor]); }}
            onPrevious={() => setCursors((c) => (c.length > 1 ? c.slice(0, -1) : c))}
          />
        )}
      </Card>
      <CreativePreviewModal
        ad={selectedAd}
        accountId={activeAccountId}
        admin
        currency={currency}
        onClose={() => setSelectedAd(null)}
      />
    </div>
  );
}
