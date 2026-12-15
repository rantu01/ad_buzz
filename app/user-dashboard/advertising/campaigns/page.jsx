"use client";

import React, { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { Download, BarChart3, Wallet, MousePointerClick, TrendingUp, Filter } from "lucide-react";
import {
  Card, MetricCard, ErrorState, EmptyState, Spinner, formatMoney, formatNumber, formatPercent,
} from "@/app/Component/Advertising/ui";
import {
  AccountSelector, DateRangeControl, RefreshButton, SearchInput, MetricTabs,
} from "@/app/Component/Advertising/controls";
import { CampaignTable, toCsv, downloadCsv } from "@/app/Component/Advertising/CampaignTable";
import { useAdvertisingData, useAdvertisingAction, useDebouncedValue } from "@/app/Component/Advertising/useAdvertising";
import CreativePreviewModal from "@/app/Component/Advertising/CreativePreviewModal";

const CAMPAIGN_COLUMNS = [
  { label: "Campaign", value: (r) => r.name },
  { label: "Status", value: (r) => r.status },
  { label: "Objective", value: (r) => r.objective || "" },
  { label: "Delivery", value: (r) => r.delivery || "" },
  { label: "Results", value: (r) => r.results },
  { label: "Cost Per Result", value: (r) => r.costPerResult },
  { label: "Budget", value: (r) => r.budget },
  { label: "Amount Spent", value: (r) => r.amountSpent },
  { label: "Reach", value: (r) => r.reach },
  { label: "Impressions", value: (r) => r.impressions },
  { label: "CTR", value: (r) => r.ctr },
  { label: "Created", value: (r) => r.createdTime || "" },
];

export default function CustomerCampaignsPage() {
  // Account list and the first campaign page start together. With no explicit
  // account, the service resolves the first assigned account server-side.
  const accountsQ = useAdvertisingData("/api/advertising/accounts");
  const accounts = useMemo(() => accountsQ.data?.accounts || [], [accountsQ.data]);
  const [accountId, setAccountId] = useState("");
  // Opened from an ad account's three-dot menu: ?accountId= selects that account.
  const [queryAccount, setQueryAccount] = useState("");
  // The URL is read on the client (SSR cannot see it). Hold the first request
  // until it is resolved, otherwise the service would briefly return the
  // first assigned account instead of the one the customer clicked.
  const [queryReady, setQueryReady] = useState(false);
  const activeAccountId = accountId || queryAccount || accounts[0]?.metaAccountId || "";
  const [type, setType] = useState("campaigns");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [range, setRange] = useState("last_30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [selectedAd, setSelectedAd] = useState(null);
  const action = useAdvertisingAction();
  const [cursors, setCursors] = useState([""]);
  const cursor = cursors[cursors.length - 1];

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = new URLSearchParams(window.location.search).get("accountId") || "";
    const digits = raw.replace(/^act_/i, "").replace(/\D/g, "");
    queueMicrotask(() => {
      if (digits) setQueryAccount(`act_${digits}`);
      setQueryReady(true);
    });
  }, []);

  const resetPaging = () => setCursors([""]);

  // Keep the address bar in sync when the customer switches accounts here.
  const handleAccountChange = (nextId) => {
    setAccountId(nextId);
    setSelectedAd(null);
    resetPaging();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (nextId) params.set("accountId", nextId);
      else params.delete("accountId");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }
  };

  const url = useMemo(() => {
    const p = new URLSearchParams({ type, status, search: debouncedSearch, range, limit: "25", page: String(cursors.length) });
    if (range === "custom") { p.set("from", from); p.set("to", to); }
    if (cursor) p.set("after", cursor);
    if (accountId || queryAccount) p.set("accountId", accountId || queryAccount);
    return `/api/advertising/campaigns?${p.toString()}`;
  }, [accountId, queryAccount, type, status, debouncedSearch, range, from, to, cursor, cursors.length]);

  const { data, loading, error, reload } = useAdvertisingData(url, { refreshToken, enabled: queryReady });
  const summary = data?.summary || {};
  const currency = data?.account?.currency || "USD";
  const pagination = data?.pagination || null;
  const loadingMore = loading && Boolean(data);

  const handleToggle = async (campaign, next) => {
    const verb = next === "ACTIVE" ? "enable" : "pause";
    const confirm = await Swal.fire({
      title: `${verb.charAt(0).toUpperCase() + verb.slice(1)} campaign?`,
      html: `<p class="text-sm text-slate-600">“${String(campaign.name || "").replace(/[<>&]/g, "")}” will be ${verb}d on Meta. This action is sent to the Meta Marketing API and cannot be undone here.</p>`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: `Yes, ${verb} it`,
      cancelButtonText: "Cancel",
      confirmButtonColor: "#F48E2B",
      reverseButtons: true,
    });
    if (!confirm.isConfirmed) return;
    setBusyId(campaign.id);
    const res = await action("/api/advertising/campaigns/status", {
      body: JSON.stringify({ accountId: activeAccountId, campaignId: campaign.id, status: next }),
    });
    setBusyId(null);
    if (res.ok) {
      await Swal.fire({ icon: "success", title: "Campaign updated", text: res.data?.message || "Meta confirmed the change.", timer: 1400, showConfirmButton: false });
      reload();
    } else {
      await Swal.fire({ icon: "error", title: "Update failed", text: res.data?.message || "Meta rejected the request." });
    }
  };

  const exportCsv = () => {
    if (!data?.campaigns?.length) return;
    downloadCsv(`campaigns-${activeAccountId}-${Date.now()}.csv`, toCsv(data.campaigns, CAMPAIGN_COLUMNS));
  };

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400 sm:text-xs">Advertising / Campaigns</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">Campaign Management</h1>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500 sm:text-sm">Review campaign delivery, spend, and performance across your assigned ad accounts.</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            onClick={exportCsv}
            disabled={!data?.campaigns?.length}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-200 disabled:opacity-50 sm:h-8 sm:text-xs"
          >
            <Download size={13} />
            <span>Export</span>
          </button>
          <RefreshButton loading={loading} onClick={() => setRefreshToken((v) => v + 1)} />
        </div>
      </div>

      {error && !data && <Card><ErrorState message={error} onRetry={reload} /></Card>}

      <Card className="p-3 sm:p-4">
        {accountsQ.loading && !accountsQ.data && (
          <div className="flex items-center gap-2 px-1 py-2 text-[11px] text-slate-500 animate-pulse sm:text-xs">
            <Spinner size={12} /> Loading your ad accounts…
          </div>
        )}
        {accountsQ.error && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[11px] leading-5 text-red-700 sm:text-xs">
            Unable to load assigned ad accounts: {accountsQ.error}
          </div>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="min-w-0">
            <p className="mb-1.5 text-[11px] font-medium text-slate-500 sm:hidden">Ad account</p>
            <AccountSelector accounts={accounts} value={activeAccountId} onChange={handleAccountChange} />
          </div>
          {!accountsQ.loading && !accounts.length && (
            <span className="text-[11px] leading-5 text-amber-600 sm:text-xs">No ad accounts are assigned to you. Ask an administrator to assign one.</span>
          )}
        </div>
        {data?.account && (
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500 sm:flex sm:flex-wrap sm:items-center sm:gap-x-5 sm:gap-y-1.5 sm:text-xs">
            <div className="min-w-0 col-span-2 sm:col-auto">
              <span className="text-slate-400 sm:hidden">Account</span>
              <p className="mt-0.5 min-w-0 break-words font-medium text-slate-700 sm:mt-0 sm:font-normal"><span className="hidden text-slate-500 sm:inline">Account: </span><strong className="font-medium text-slate-700">{data.account.name}</strong></p>
            </div>
            <div className="min-w-0">
              <span className="text-slate-400 sm:hidden">Account ID</span>
              <p className="mt-0.5 break-all font-medium text-slate-600 sm:mt-0 sm:break-normal sm:font-normal"><span className="hidden text-slate-500 sm:inline">ID: </span><span className="font-medium text-slate-600">{String(data.account.metaAccountId || "").replace(/^act_/, "")}</span></p>
            </div>
            <div className="min-w-0">
              <span className="text-slate-400 sm:hidden">Currency</span>
              <p className="mt-0.5 font-medium text-slate-600 sm:mt-0 sm:font-normal"><span className="hidden text-slate-500 sm:inline">Currency: </span><span className="font-medium text-slate-600">{data.account.currency}</span></p>
            </div>
            <div className="min-w-0">
              <span className="text-slate-400 sm:hidden">Payment status</span>
              <p className="mt-0.5 font-medium text-slate-700 sm:mt-0 sm:font-normal"><span className="hidden text-slate-500 sm:inline">Payment status: </span><strong className="font-medium text-slate-700">{data.account.paymentStatus || "unavailable"}</strong></p>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
        <MetricCard label="Total campaigns" value={formatNumber(summary.totalCampaigns)} sub="Selected account" icon={BarChart3} loading={loading && !data} index={0} />
        <MetricCard label="Total spend" value={formatMoney(summary.totalSpend, currency)} sub="Selected date range" icon={Wallet} loading={loading && !data} index={1} />
        <MetricCard label="Impressions" value={formatNumber(summary.impressions)} sub="All campaigns" icon={MousePointerClick} loading={loading && !data} index={2} />
        <MetricCard label="CTR (all)" value={formatPercent(summary.ctr)} sub="Clicks / impressions" icon={MousePointerClick} loading={loading && !data} index={3} />
        <MetricCard label="ROAS (avg)" value={summary.roas == null ? "—" : `${Number(summary.roas).toFixed(2)}x`} sub="Purchase value / spend" icon={TrendingUp} loading={loading && !data} index={4} />
        <MetricCard label="Credit left" value={summary.creditLeft == null ? "—" : formatMoney(summary.creditLeft, currency)} sub="Where data is available" icon={Wallet} loading={loading && !data} index={5} />
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-3 py-3 sm:px-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <MetricTabs options={[{ value: "campaigns", label: "Campaigns" }, { value: "adsets", label: "Ad Sets" }, { value: "ads", label: "Ads" }]} value={type} onChange={(v) => { setType(v); if (v !== "ads") setSelectedAd(null); resetPaging(); }} />
            <select
              aria-label="Active filter"
              value={status}
              onChange={(e) => { setStatus(e.target.value); resetPaging(); }}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] text-slate-600 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100 sm:h-8"
            >
              <option value="all">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PAUSED">Paused</option>
              <option value="ARCHIVED">Archived</option>
            </select>
            <div className="hidden md:block">
              <DateRangeControl value={range} from={from} to={to} compact onChange={({ range: r, from: f, to: t }) => { setRange(r); setFrom(f); setTo(t); resetPaging(); }} />
            </div>
          </div>
          <div className="flex w-full items-center gap-2 lg:w-auto">
            <div className="min-w-0 flex-1 sm:w-56 sm:flex-none"><SearchInput value={search} onChange={(v) => { setSearch(v); resetPaging(); }} placeholder={`Search ${type === "ads" ? "ads" : type === "adsets" ? "ad sets" : "campaigns"} or ID`} /></div>
            <Filter size={14} className="hidden shrink-0 text-slate-300 sm:block" />
          </div>
        </div>
        <div className="border-b border-slate-100 px-3 py-2.5 sm:px-4 md:hidden">
          <DateRangeControl value={range} from={from} to={to} compact onChange={({ range: r, from: f, to: t }) => { setRange(r); setFrom(f); setTo(t); resetPaging(); }} />
        </div>

        {!accountsQ.loading && !accounts.length ? (
          <EmptyState
            icon={BarChart3}
            title="No ad accounts are assigned to you"
            message="Ask an administrator to assign an ad account to see campaigns here."
            compact
          />
        ) : (
          <CampaignTable
            key={`${type}:${status}:${debouncedSearch}:${range}:${cursors.length}:${cursor}`}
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
        currency={currency}
        onClose={() => setSelectedAd(null)}
      />
    </div>
  );
}
