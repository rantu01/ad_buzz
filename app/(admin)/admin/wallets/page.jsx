"use client";

import { useEffect, useState, useCallback } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Search, Wallet, Users, Activity, Lock, Unlock, ArrowUpDown } from "lucide-react";
import { useAdmin } from "../components/AdminProvider";
import { hasPermission } from "@/lib/permissions";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { authFetch } from "@/lib/authFetch";
import { formatDate, formatTime } from "@/lib/dateFormat";
import { HighlightedName, HighlightedGroupNo, isSystemUserRole } from "@/app/Component/UserIdentity";
import { getUsdtRateFromSettings, isGlobalClient, usdToUsdt, formatUsd, formatAmount } from "@/lib/currency";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  { value: "all", label: "All Status" },
  { value: "active", label: "Active" },
  { value: "frozen", label: "Frozen" },
];

const CUSTOMER_TYPE_OPTIONS = [
  { value: "all", label: "All Types" },
  { value: "bdt_client", label: "BDT Client" },
  { value: "global_client", label: "Global Client (USDT)" },
];

const SORT_OPTIONS = [
  { value: "newest", label: "Newest First" },
  { value: "balance_desc", label: "Balance: High to Low" },
  { value: "balance_asc", label: "Balance: Low to High" },
  { value: "name_asc", label: "Name: A–Z" },
];

function formatMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function getInitials(name, email) {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function SkeletonCard() {
  return (
    <article className="animate-pulse space-y-2.5 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-200" />
          <div className="min-w-0 space-y-1">
            <div className="h-4 w-40 bg-slate-200 rounded" />
            <div className="h-3 w-32 bg-slate-200 rounded" />
          </div>
        </div>
        <div className="h-6 w-20 bg-slate-200 rounded-full shrink-0" />
      </div>
      <div className="grid grid-cols-4 gap-3 text-[11px]">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i}>
            <div className="h-3 w-16 bg-slate-200 rounded mb-1" />
            <div className="h-5 w-20 bg-slate-200 rounded" />
          </div>
        ))}
      </div>
    </article>
  );
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      <td className="px-4 py-3"><div className="flex items-center gap-3"><div className="h-9 w-9 rounded-xl bg-slate-200" /><div className="h-4 w-36 bg-slate-200 rounded" /></div></td>
      <td className="px-4 py-3"><div className="h-4 w-28 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3"><div className="h-5 w-16 rounded-full bg-slate-200" /></td>
      <td className="px-4 py-3 text-right"><div className="ml-auto h-5 w-24 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3 text-right"><div className="ml-auto h-4 w-16 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3"><div className="h-5 w-20 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3"><div className="h-8 w-24 rounded-xl bg-slate-200" /></td>
    </tr>
  );
}

export default function WalletsPage() {
  const { profile, access } = useAdmin();
  const { user } = useAuth();
  const settings = useSettings();
  const usdtRate = getUsdtRateFromSettings(settings);
  const role = profile?.role || "customer";
  const livePerms = access?.permissions;
  const canManageWallets = hasPermission(role, "manage_wallets", livePerms) || role === "admin" || role === "director";

  const [wallets, setWallets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [customerType, setCustomerType] = useState("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [lastLoadedAt, setLastLoadedAt] = useState(null);
  const [error, setError] = useState("");

  const loadWallets = useCallback(async () => {
    if (!user?.uid) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        search,
        status,
        customerType,
        sort,
        page: page.toString(),
        limit: PAGE_SIZE.toString(),
      });
      const res = await authFetch(`/api/admin/wallets?${params.toString()}`, {}, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load wallets");
      setWallets(data.wallets || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
      setSummary(data.summary || null);
      setLastLoadedAt(new Date());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [user, search, status, customerType, sort, page]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await loadWallets();
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [loadWallets]);

  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
  };

  const handleFilterChange = (setter, value) => {
    setter(value);
    setPage(1);
  };

  const handleRefresh = () => {
    loadWallets();
  };

  const startIdx = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(page * PAGE_SIZE, total);

  const formatDisplayBalance = (user) => {
    const balance = Number(user.availableBalance || 0);
    if (isGlobalClient(user.customerType)) {
      const usdt = usdToUsdt(balance, usdtRate);
      return (
        <>
          <span className="font-semibold text-slate-900 tabular-nums">{formatAmount(usdt)} <span className="text-xs font-medium text-slate-500 ml-1">USDT</span></span>
          <span className="block text-[10px] text-slate-400 tabular-nums" title={formatUsd(balance)}>≈ {formatUsd(balance)} USD</span>
        </>
      );
    }
    return <span className="font-semibold text-slate-900 tabular-nums">${formatMoney(balance)}</span>;
  };

  const getStatusBadge = (user) => {
    const frozen = user.accountStatus === "frozen" || user.isFrozen === true;
    return frozen
      ? <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700"><span className="h-1.5 w-1.5 rounded-full bg-red-500" /> Frozen</span>
      : <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Active</span>;
  };

  const getCustomerTypeBadge = (user) => {
    const isGlobal = isGlobalClient(user.customerType);
    return isGlobal
      ? <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">Global (USDT)</span>
      : <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600">BDT Client</span>;
  };

  if (loading && !wallets.length) {
    return (
      <div className="space-y-5" aria-label="Loading wallets">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Wallets</h1>
            <p className="text-sm text-slate-500 mt-1">Manage all user wallets and balances</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="animate-pulse rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="h-4 w-24 bg-slate-200 rounded mb-2" />
              <div className="h-8 w-32 bg-slate-200 rounded" />
            </div>
          ))}
        </div>
        <div className="divide-y divide-slate-100">
          {[...Array(5)].map((_, i) => <SkeletonCard key={i} />)}
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-secondary">Banking &amp; Accounts</p>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Wallets</h1>
          <p className="mt-1 text-sm text-slate-500">View and manage all user wallet balances, transactions, and permissions</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {lastLoadedAt && (
            <span className="hidden sm:inline-flex items-center rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-500 tabular-nums">
              Updated {formatTime(lastLoadedAt)}
            </span>
          )}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
            aria-label="Refresh wallets"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Total Wallets</p>
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <Wallet size={18} />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">{summary.totalWallets.toLocaleString()}</p>
            <p className="mt-1.5 text-xs text-slate-500">{summary.activeWallets} active · {summary.frozenWallets} frozen</p>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Total Wallet Balance</p>
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <Activity size={18} />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">${formatMoney(summary.totalBalance)}</p>
            <p className="mt-1.5 text-xs text-slate-500">Combined available balance</p>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Total Earned</p>
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Users size={18} />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">${formatMoney(summary.totalEarned)}</p>
            <p className="mt-1.5 text-xs text-slate-500">Lifetime credited amount</p>
          </article>

          <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Transactions</p>
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
                <Activity size={18} />
              </span>
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">{summary.totalTransactions.toLocaleString()}</p>
            <p className="mt-1.5 text-xs text-slate-500">All wallet transactions</p>
          </article>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:min-w-[280px] sm:flex-1 sm:max-w-md">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search name, email, UID, wallet ID, phone, group..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 outline-none"
              aria-label="Search wallets"
            />
            {search && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <span className="text-[12px]">✕</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={status}
              onChange={(e) => handleFilterChange(setStatus, e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white shrink-0"
            >
              {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>

            <select
              value={customerType}
              onChange={(e) => handleFilterChange(setCustomerType, e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white shrink-0"
            >
              {CUSTOMER_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>

            <select
              value={sort}
              onChange={(e) => handleFilterChange(setSort, e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white shrink-0 flex items-center gap-1"
            >
              <ArrowUpDown className="h-4 w-4" />
              {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button type="button" onClick={handleRefresh}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 transition hover:bg-red-100">
            Retry
          </button>
        </div>
      )}

      {/* Wallets List */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-6 sm:py-3.5">
          <p className="text-xs text-slate-500 sm:text-sm">
            {loading ? "Loading wallets..." : `Showing ${startIdx}–${endIdx} of ${total.toLocaleString()} wallet${total === 1 ? "" : "s"}`}
          </p>
        </div>

        {/* Mobile Card View (< md) */}
        <div className="divide-y divide-slate-100 md:hidden">
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => <SkeletonCard key={i} />)
          ) : wallets.length === 0 ? (
            <div className="px-4 py-12 text-center text-sm text-slate-500">
              <Wallet className="mx-auto h-10 w-10 text-slate-300 mb-3" />
              <p className="font-semibold text-slate-700">No wallets found</p>
              <p className="mt-1 text-xs text-slate-400">Try adjusting your search or filters</p>
            </div>
          ) : (
            wallets.map((wallet) => {
              const frozen = wallet.accountStatus === "frozen" || wallet.isFrozen === true;
              return (
                <article key={wallet.uid} className="space-y-3 p-4 transition-colors hover:bg-slate-50/50">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold"
                        style={{ background: `linear-gradient(135deg, ${settings?.primaryColor || "#135B9A"}, ${settings?.secondaryColor || "#F48E2B"})`, color: "white" }}
                      >
                        {getInitials(wallet.displayName, wallet.email)}
                      </span>
                      <div className="min-w-0">
                        <HighlightedName name={wallet.displayName || wallet.email || wallet.uid} className="text-sm leading-5" />
                        <p className="mt-0.5 truncate text-xs text-slate-500">{wallet.email}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <HighlightedGroupNo groupNo={wallet.customId} className="text-[11px] leading-4 font-mono" showEmpty fallback="—" />
                          <span className="text-[10px] text-slate-400 font-mono">{wallet.uid?.slice(0, 8)}...</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {getStatusBadge(wallet)}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-100 bg-slate-50/50 p-3 text-[11px]">
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Balance</span>
                      {formatDisplayBalance(wallet)}
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Type</span>
                      {getCustomerTypeBadge(wallet)}
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Tx Count</span>
                      <span className="font-semibold text-slate-900 tabular-nums">{wallet.txCount?.toLocaleString() || 0}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Last Activity</span>
                      <span className="font-medium text-slate-700">{wallet.lastTxAt ? `${formatDate(wallet.lastTxAt)} ${formatTime(wallet.lastTxAt)}` : "—"}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0 text-xs text-slate-500">
                      Group: <HighlightedGroupNo groupNo={wallet.groupName} className="font-mono text-slate-700" showEmpty fallback="No group" />
                    </div>
                    <button
                      type="button"
                      onClick={() => window.location.href = `/admin/wallets/${wallet.uid}`}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                    >
                      Open Wallet
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Tablet & Desktop Table View (md+) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[1100px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-slate-50 text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                <th className="py-3 px-4 min-w-[280px]">Account Holder</th>
                <th className="py-3 px-4">Wallet ID / UID</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Balance</th>
                <th className="py-3 px-4 text-right">Total In / Out</th>
                <th className="py-3 px-4">Transactions</th>
                <th className="py-3 px-4">Status / Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
              ) : wallets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <Wallet className="mx-auto h-10 w-10 text-slate-300 mb-3" />
                    <p className="font-semibold text-slate-700">No wallets found</p>
                    <p className="mt-1 text-xs text-slate-400">Try adjusting your search or filters</p>
                  </td>
                </tr>
              ) : (
                wallets.map((wallet) => {
                  const frozen = wallet.accountStatus === "frozen" || wallet.isFrozen === true;
                  return (
                    <tr key={wallet.uid} className="hover:bg-slate-50/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                            style={{ background: `linear-gradient(135deg, ${settings?.primaryColor || "#135B9A"}, ${settings?.secondaryColor || "#F48E2B"})` }}
                          >
                            {getInitials(wallet.displayName, wallet.email)}
                          </span>
                          <div className="min-w-0">
                            <HighlightedName name={wallet.displayName || wallet.email || wallet.uid} className="text-sm leading-5" />
                            <p className="mt-0.5 truncate text-xs text-slate-500 max-w-[200px]">{wallet.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div className="font-mono text-slate-700">{wallet.customId || "—"}</div>
                        <div className="text-slate-400 truncate max-w-[120px]">{wallet.uid}</div>
                      </td>
                      <td className="py-3 px-4">{getCustomerTypeBadge(wallet)}</td>
                      <td className="py-3 px-4 text-right font-medium tabular-nums">
                        {formatDisplayBalance(wallet)}
                      </td>
                      <td className="py-3 px-4 text-right text-[11px]">
                        <div className="text-emerald-600 font-medium">+${formatMoney(wallet.totalCredited || 0)}</div>
                        <div className="text-red-600 font-medium">−${formatMoney(wallet.totalDebited || 0)}</div>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600">
                        <div className="font-semibold text-slate-900 tabular-nums">{wallet.txCount?.toLocaleString() || 0}</div>
                        <div className="text-slate-400">{wallet.lastTxAt ? `${formatDate(wallet.lastTxAt)}` : "—"}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col items-end gap-2 min-w-[140px]">
                          {getStatusBadge(wallet)}
                          <button
                            type="button"
                            onClick={() => window.location.href = `/admin/wallets/${wallet.uid}`}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                          >
                            Open
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {!loading && total > 0 && totalPages > 1 && (
          <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-6 sm:py-4 rounded-b-xl flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs tabular-nums text-slate-500 sm:text-sm">
              Page {page} of {totalPages} · {total.toLocaleString()} wallets total
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <ChevronLeft size={14} />
                <span className="hidden sm:inline">Previous</span>
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}