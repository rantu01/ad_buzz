"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  History,
  Inbox,
  Layers,
  RefreshCw,
  Search,
  SearchX,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useAdmin } from "../components/AdminProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import ModalFrame from "@/app/Component/ModalFrame";
import useAdAccountRealtime from "@/app/Component/Hooks/useAdAccountRealtime";
import { authFetch } from "@/lib/authFetch";
import { formatDateTime } from "@/lib/dateFormat";

const ITEMS_PER_PAGE = 20;
const EMPTY_ARRAY = [];

function timeAgo(date) {
  if (!date) return "\u2014";
  const diffMs = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function StatusBadge({ status, metaStatusLabel }) {
  const label =
    metaStatusLabel ||
    (status === "active"
      ? "Active"
      : status === "disabled"
        ? "Disabled"
        : "Paused");
  const isActive = status === "active";
  const isDisabled = status === "disabled";

  const toneClass = isActive
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : isDisabled
      ? "bg-red-50 text-red-700 border-red-200"
      : "bg-amber-50 text-amber-700 border-amber-200";

  const dotClass = isActive
    ? "bg-emerald-500"
    : isDisabled
      ? "bg-red-500"
      : "bg-amber-500";

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function getSpendBarColor(spendPct) {
  if (spendPct > 90) return "bg-red-500";
  if (spendPct > 70) return "bg-amber-500";
  return "bg-emerald-500";
}

function PageSkeleton() {
  return (
    <div className="min-w-0 space-y-6">
      {/* Header skeleton */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between animate-pulse">
        <div className="space-y-2">
          <div className="h-3 w-32 rounded bg-slate-200" />
          <div className="h-7 w-56 rounded bg-slate-200" />
          <div className="h-4 w-72 max-w-full rounded bg-slate-100" />
        </div>
        <div className="h-9 w-32 rounded-xl bg-slate-200" />
      </div>

      {/* KPI skeleton */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:rounded-2xl sm:p-5 animate-pulse"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="h-3.5 w-24 rounded bg-slate-200" />
              <div className="h-8 w-8 rounded-xl bg-slate-100 sm:h-9 sm:w-9" />
            </div>
            <div className="mt-4 h-7 w-28 rounded bg-slate-200" />
            <div className="mt-3 h-4 w-20 rounded-md bg-slate-100" />
          </div>
        ))}
      </div>

      {/* Table card skeleton */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm animate-pulse">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="h-5 w-36 rounded bg-slate-200" />
          <div className="h-10 w-full rounded-xl bg-slate-100 sm:max-w-xs" />
        </div>
        {/* Mobile skeleton */}
        <div className="divide-y divide-slate-100 md:hidden">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="space-y-1.5 flex-1">
                  <div className="h-4 w-3/5 rounded bg-slate-200" />
                  <div className="h-3 w-2/5 rounded bg-slate-100" />
                </div>
                <div className="h-5 w-16 rounded-full bg-slate-100" />
              </div>
              <div className="h-14 w-full rounded-xl bg-slate-50" />
              <div className="flex gap-2">
                <div className="h-9 flex-1 rounded-xl bg-slate-100" />
                <div className="h-9 w-24 rounded-xl bg-slate-200" />
              </div>
            </div>
          ))}
        </div>
        {/* Desktop skeleton */}
        <div className="hidden divide-y divide-slate-100 md:block">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-5 py-4">
              <div className="w-1/4 space-y-1.5">
                <div className="h-4 w-40 rounded bg-slate-200" />
                <div className="h-3 w-28 rounded bg-slate-100" />
              </div>
              <div className="h-5 w-16 rounded-full bg-slate-100" />
              <div className="flex-1 space-y-1.5">
                <div className="h-4 w-28 rounded bg-slate-200" />
                <div className="h-1.5 w-32 rounded-full bg-slate-100" />
              </div>
              <div className="h-4 w-20 rounded bg-slate-100" />
              <div className="flex gap-2">
                <div className="h-8 w-24 rounded-xl bg-slate-100" />
                <div className="h-8 w-20 rounded-xl bg-slate-200" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function AdminAdAccountsTopUpPage() {
  const { user } = useAuth();
  const { profile } = useAdmin();
  const settings = useSettings();
  const defaultDollarRate = settings?.dollarRate || 129;
  const queryClient = useQueryClient();

  const [topUpModal, setTopUpModal] = useState(null);
  const [topUpAmount, setTopUpAmount] = useState("");
  const [topUpLoading, setTopUpLoading] = useState(false);
  const [topUpError, setTopUpError] = useState("");
  const [topUpKey, setTopUpKey] = useState("");

  const [historyModal, setHistoryModal] = useState(null);
  const [historyData, setHistoryData] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const adAccountsQuery = useQuery({
    queryKey: ["admin", "ad-accounts", "list", user?.uid || ""],
    queryFn: async () => {
      const res = await authFetch("/api/admin/ad-accounts?includeUnassigned=true", {}, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load data");
      return data.adAccounts || [];
    },
    enabled: Boolean(user?.uid),
  });
  const adAccounts = adAccountsQuery.data ?? EMPTY_ARRAY;
  const isLoading = adAccountsQuery.isLoading;
  const error = adAccountsQuery.error ? adAccountsQuery.error.message || "Failed to load data" : "";
  const lastRefreshedAt = adAccountsQuery.dataUpdatedAt
    ? new Date(adAccountsQuery.dataUpdatedAt)
    : null;

  const { syncing: metaSyncing, syncError: metaSyncError } = useAdAccountRealtime({
    uid: user?.uid || profile?.uid || undefined,
    queryClient,
    queryKey: ["admin", "ad-accounts", "list", user?.uid || ""],
  });

  const filteredAccounts = useMemo(() => {
    if (!search) return adAccounts;
    const q = search.toLowerCase();
    return adAccounts.filter(
      (a) =>
        (a.metaAccountName || a.name || "")?.toLowerCase().includes(q) ||
        (a.metaAccountId || a.accountId || "")?.toLowerCase().includes(q) ||
        (a.email || "")?.toLowerCase().includes(q)
    );
  }, [adAccounts, search]);

  const totalPages = Math.ceil(filteredAccounts.length / ITEMS_PER_PAGE);
  const startIndex = filteredAccounts.length === 0 ? 0 : (page - 1) * ITEMS_PER_PAGE + 1;
  const endIndex = Math.min(page * ITEMS_PER_PAGE, filteredAccounts.length);
  const paginatedAccounts = filteredAccounts.slice(
    (page - 1) * ITEMS_PER_PAGE,
    page * ITEMS_PER_PAGE
  );

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return "0.00";
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const { totalBudget, totalSpent, activeCount } = useMemo(() => {
    let budget = 0;
    let spent = 0;
    let active = 0;
    for (const a of adAccounts) {
      budget += Number(a.metaSpendCap || a.spendCap || 0);
      spent += a.metaStatus != null ? Number(a.metaAmountSpent || 0) : Number(a.spent || 0);
      if (a.status === "active") active += 1;
    }
    return { totalBudget: budget, totalSpent: spent, activeCount: active };
  }, [adAccounts]);

  const totalSpendPct = totalBudget > 0 ? Math.min((totalSpent / totalBudget) * 100, 100) : 0;

  const openTopUp = (account) => {
    setTopUpModal(account);
    setTopUpAmount("");
    setTopUpError("");
    setTopUpKey(
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
  };

  const handleTopUp = async () => {
    if (topUpLoading) return;
    const amount = Number(topUpAmount);
    if (!amount || amount <= 0) {
      setTopUpError("Enter a valid positive amount");
      return;
    }
    setTopUpLoading(true);
    setTopUpError("");
    try {
      const res = await authFetch(
        "/api/admin/ad-accounts/top-up",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accountId: topUpModal._id,
            amount,
            idempotencyKey: topUpKey,
          }),
        },
        user
      );
      const data = await res.json();
      if (data.success) {
        setTopUpModal(null);
        queryClient.invalidateQueries({ queryKey: ["admin", "ad-accounts", "list"] });
      } else {
        setTopUpError(data.message || "Top-up failed");
      }
    } catch (err) {
      setTopUpError(err.message || "Top-up failed");
    } finally {
      setTopUpLoading(false);
    }
  };

  const openHistory = async (account) => {
    setHistoryModal(account);
    setHistoryLoading(true);
    setHistoryData([]);
    try {
      const res = await authFetch(
        `/api/user/ad-accounts/history?accountId=${account._id}`,
        {},
        user
      );
      const data = await res.json();
      if (data.success) {
        setHistoryData(data.history || []);
      }
    } catch {
    } finally {
      setHistoryLoading(false);
    }
  };

  if (isLoading) {
    return <PageSkeleton />;
  }

  return (
    <div className="min-w-0 space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-secondary">
            Balance Management
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Ad Accounts TopUp
          </h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Top up any ad account with unlimited balance and review recent transaction history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {metaSyncing && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-primary-200 bg-primary-100/60 px-3 py-1.5 text-xs font-medium text-primary">
              <RefreshCw size={13} className="animate-spin" />
              Syncing Meta data...
            </span>
          )}
          {!metaSyncing && metaSyncError && (
            <span
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-700"
              title="Meta sync could not complete. Showing the last successful sync."
            >
              <AlertTriangle size={13} />
              Showing last sync
            </span>
          )}
          {!metaSyncing && !metaSyncError && lastRefreshedAt && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5DED6] bg-white px-3 py-1.5 text-xs font-medium text-slate-500">
              <Clock size={13} className="text-slate-400" />
              Updated {timeAgo(lastRefreshedAt)}
            </span>
          )}
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/90 px-4 py-3 text-xs text-red-700 sm:text-sm"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <AlertCircle size={16} className="shrink-0 text-red-500" />
            <span className="min-w-0 break-words font-medium">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => adAccountsQuery.refetch()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
          >
            <RefreshCw size={12} />
            Retry
          </button>
        </div>
      )}

      {/* KPI summary cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <article className="relative min-w-0 overflow-hidden rounded-xl border border-secondary-200 bg-white p-3.5 shadow-sm transition-all duration-200 hover:border-secondary hover:shadow-md sm:rounded-2xl sm:p-5">
          <div
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-secondary to-amber-400"
            aria-hidden="true"
          />
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 sm:text-xs">
              Admin Balance
            </span>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary-100 text-secondary-700 sm:h-9 sm:w-9">
              <Wallet size={17} />
            </span>
          </div>
          <div className="mt-3 break-words text-lg font-bold tracking-tight text-slate-900 sm:text-2xl">
            Unlimited
          </div>
          <div className="mt-2.5 inline-flex items-center rounded-md bg-secondary-100 px-2 py-0.5 text-[11px] font-semibold text-secondary-700">
            No restrictions
          </div>
        </article>

        <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md sm:rounded-2xl sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 sm:text-xs">
              Total Accounts
            </span>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary sm:h-9 sm:w-9">
              <Layers size={17} />
            </span>
          </div>
          <div className="mt-3 break-words text-lg font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
            {adAccounts.length.toLocaleString()}
          </div>
          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            {activeCount.toLocaleString()} Active
          </div>
        </article>

        <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md sm:rounded-2xl sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 sm:text-xs">
              Total Budget
            </span>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 sm:h-9 sm:w-9">
              <DollarSign size={17} />
            </span>
          </div>
          <div className="mt-3 break-words text-lg font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
            ${formatMoney(totalBudget)}
          </div>
          <p className="mt-2.5 truncate text-[11px] text-slate-400">
            Combined spend cap
          </p>
        </article>

        <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md sm:rounded-2xl sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 sm:text-xs">
              Total Spent
            </span>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 sm:h-9 sm:w-9">
              <TrendingUp size={17} />
            </span>
          </div>
          <div className="mt-3 break-words text-lg font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
            ${formatMoney(totalSpent)}
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${getSpendBarColor(totalSpendPct)}`}
                style={{ width: `${totalSpendPct}%` }}
              />
            </div>
            <span className="shrink-0 text-[11px] font-medium text-slate-500 tabular-nums">
              {totalSpendPct.toFixed(0)}%
            </span>
          </div>
        </article>
      </div>

      {/* Accounts section */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {/* Toolbar */}
        <div className="border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 sm:text-base">
                Ad Accounts
              </h2>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
                {search
                  ? `${filteredAccounts.length} of ${adAccounts.length}`
                  : adAccounts.length}
              </span>
            </div>

            <div className="relative w-full shrink-0 sm:max-w-xs">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                <Search size={15} />
              </span>
              <input
                type="text"
                placeholder="Search by name, ID, or email..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                aria-label="Search ad accounts"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400 transition hover:text-slate-600"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Empty state (shared across mobile & desktop when no results) */}
        {filteredAccounts.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              {search ? <SearchX size={22} /> : <Inbox size={22} />}
            </span>
            <p className="mt-3 text-sm font-semibold text-slate-700">
              {search ? "No matching ad accounts" : "No ad accounts found"}
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-400">
              {search
                ? `We couldn't find any account matching "${search}". Try a different name, account ID, or email.`
                : "Ad accounts will appear here once they are synced or added to the system."}
            </p>
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
              >
                <X size={13} />
                Clear search
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Compact Card View (< md) */}
            <div className="divide-y divide-slate-100 md:hidden">
              {paginatedAccounts.map((acc) => {
                const budgetNum = Number(acc.metaSpendCap ?? acc.spendCap ?? 0);
                const spentNum =
                  acc.metaStatus != null
                    ? Number(acc.metaAmountSpent ?? 0)
                    : Number(acc.spent || 0);
                const remaining = acc.remainingBalance;
                const spendPct =
                  budgetNum > 0 ? Math.min((spentNum / budgetNum) * 100, 100) : 0;
                const cleanId = (acc.metaAccountId || acc.accountId || "").replace(/^act_/, "");
                return (
                  <article key={acc._id} className="space-y-3 p-4 transition-colors hover:bg-slate-50/50">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {acc.metaAccountName || acc.name}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-xs text-primary">
                          ID: {cleanId || "\u2014"}
                        </p>
                      </div>
                      <StatusBadge status={acc.status} metaStatusLabel={acc.metaStatusLabel} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                      <div className="min-w-0">
                        <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          Remaining
                        </span>
                        <span className="mt-0.5 block truncate text-xs font-semibold text-slate-900 tabular-nums">
                          {remaining == null
                            ? "N/A"
                            : `${acc.currency || "USD"} $${formatMoney(remaining)}`}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          Budget
                        </span>
                        <span className="mt-0.5 block truncate text-xs font-semibold text-emerald-700 tabular-nums">
                          ${formatMoney(budgetNum)}
                        </span>
                      </div>
                      <div className="min-w-0 text-right">
                        <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          Spent
                        </span>
                        <span className="mt-0.5 block truncate text-xs font-semibold text-slate-700 tabular-nums">
                          ${formatMoney(spentNum)}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${getSpendBarColor(spendPct)}`}
                            style={{ width: `${spendPct}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-[11px] font-medium text-slate-500 tabular-nums">
                          {spendPct.toFixed(0)}%
                        </span>
                      </div>
                      <div
                        className="flex items-center gap-1 text-[11px] text-slate-400"
                        title={acc.lastSyncedAt ? formatDateTime(acc.lastSyncedAt) : ""}
                      >
                        <Clock size={11} className="shrink-0" />
                        <span>
                          {metaSyncing
                            ? "Syncing..."
                            : acc.lastSyncedAt
                              ? `Refreshed ${timeAgo(acc.lastSyncedAt)}`
                              : lastRefreshedAt
                                ? "Cached"
                                : "Loading..."}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openHistory(acc)}
                        className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
                      >
                        <History size={13} />
                        Topup History
                      </button>
                      <button
                        type="button"
                        onClick={() => openTopUp(acc)}
                        className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-secondary px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-95 active:scale-[0.99]"
                      >
                        <ArrowUpCircle size={14} />
                        Top Up
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Tablet & Desktop Table View (md+) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="whitespace-nowrap px-5 py-3.5">Account</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Meta Account ID</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Status</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Remaining Balance</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Last Refreshed</th>
                    <th className="whitespace-nowrap px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedAccounts.map((acc) => {
                    const budgetNum = Number(acc.metaSpendCap ?? acc.spendCap ?? 0);
                    const spentNum =
                      acc.metaStatus != null
                        ? Number(acc.metaAmountSpent ?? 0)
                        : Number(acc.spent || 0);
                    const remaining = acc.remainingBalance;
                    const spendPct =
                      budgetNum > 0 ? Math.min((spentNum / budgetNum) * 100, 100) : 0;
                    const cleanId = (acc.metaAccountId || acc.accountId || "").replace(/^act_/, "");
                    return (
                      <tr
                        key={acc._id}
                        className="transition-colors hover:bg-slate-50/70"
                      >
                        <td className="max-w-[240px] px-5 py-4">
                          <div className="truncate font-semibold text-slate-900">
                            {acc.metaAccountName || acc.name}
                          </div>
                          {acc.email && (
                            <div className="mt-0.5 truncate text-xs text-slate-400">
                              {acc.email}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-4">
                          <span className="inline-flex items-center rounded-lg bg-primary-100/60 px-2.5 py-1 font-mono text-xs font-medium text-primary">
                            {cleanId || "\u2014"}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-4">
                          <StatusBadge
                            status={acc.status}
                            metaStatusLabel={acc.metaStatusLabel}
                          />
                        </td>
                        <td className="px-4 py-4">
                          <div className="text-sm font-semibold text-slate-900 tabular-nums">
                            {remaining == null
                              ? "N/A"
                              : `${acc.currency || "USD"} $${formatMoney(remaining)}`}
                          </div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${getSpendBarColor(spendPct)}`}
                                style={{ width: `${spendPct}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                              {spendPct.toFixed(0)}%
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                            ${formatMoney(spentNum)} / ${formatMoney(budgetNum)}
                          </div>
                        </td>
                        <td
                          className="whitespace-nowrap px-4 py-4 text-xs text-slate-500"
                          title={acc.lastSyncedAt ? formatDateTime(acc.lastSyncedAt) : ""}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Clock size={12} className="text-slate-400" />
                            {metaSyncing
                              ? "Syncing..."
                              : acc.lastSyncedAt
                                ? timeAgo(acc.lastSyncedAt)
                                : lastRefreshedAt
                                  ? "Cached"
                                  : "Loading..."}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openHistory(acc)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                            >
                              <History size={13} />
                              Topup History
                            </button>
                            <button
                              type="button"
                              onClick={() => openTopUp(acc)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-secondary px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-95 active:scale-[0.99]"
                            >
                              <ArrowUpCircle size={13} />
                              Top Up
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination footer */}
            <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
                <p className="text-xs text-slate-500 tabular-nums sm:text-sm">
                  Showing <span className="font-semibold text-slate-700">{startIndex}–{endIndex}</span> of{" "}
                  <span className="font-semibold text-slate-700">{filteredAccounts.length}</span> accounts
                </p>
                <div className="flex items-center gap-2">
                  <span className="hidden text-xs text-slate-400 tabular-nums sm:inline">
                    Page {page} of {Math.max(1, totalPages)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      aria-label="Previous page"
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 sm:px-3"
                    >
                      <ChevronLeft size={14} />
                      <span className="hidden sm:inline">Prev</span>
                    </button>
                    <span className="px-1 text-xs font-medium text-slate-600 tabular-nums sm:hidden">
                      {page}/{Math.max(1, totalPages)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                      aria-label="Next page"
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 sm:px-3"
                    >
                      <span className="hidden sm:inline">Next</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Top Up modal */}
      {topUpModal && (
        <ModalFrame
          onClose={() => setTopUpModal(null)}
          labelledBy="topup-modal-title"
          closeDisabled={topUpLoading}
          className="max-w-md"
          initialFocusSelector="#topup-amount-input"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary-100 text-secondary-700">
                  <ArrowUpCircle size={17} />
                </span>
                <h2 id="topup-modal-title" className="text-base font-semibold text-slate-900 sm:text-lg">
                  Top Up Account
                </h2>
              </div>
              <p className="mt-1 truncate pl-10 text-xs text-slate-500">
                {topUpModal.metaAccountName || topUpModal.name}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTopUpModal(null)}
              disabled={topUpLoading}
              aria-label="Close modal"
              className="shrink-0 rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-slate-500">Account</span>
                <span className="truncate font-semibold text-slate-900">
                  {topUpModal.name}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-slate-500">Current Budget</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  ${formatMoney(Number(topUpModal.metaSpendCap || topUpModal.spendCap || 0))}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-slate-200/70 pt-2.5 text-sm">
                <span className="text-slate-500">Admin Balance</span>
                <span className="inline-flex items-center rounded-md bg-secondary-100 px-2 py-0.5 text-xs font-semibold text-secondary-700">
                  Unlimited
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="topup-amount-input"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Amount (USD)
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-sm font-semibold text-slate-400">
                  $
                </span>
                <input
                  id="topup-amount-input"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={topUpAmount}
                  onChange={(e) => setTopUpAmount(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !topUpLoading) {
                      handleTopUp();
                    }
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-8 pr-4 text-sm font-semibold text-slate-900 tabular-nums placeholder:font-normal placeholder:text-slate-400 transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>

            {Number(topUpAmount) > 0 && (() => {
              const amt = Number(topUpAmount);
              const curBudget = Number(topUpModal.metaSpendCap || topUpModal.spendCap || 0);
              const newBudget = curBudget + amt;
              return (
                <div className="space-y-2 rounded-xl border border-primary-200 bg-primary-100/50 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                    Updated Budget Preview
                  </p>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">Current Budget</span>
                    <span className="font-medium text-slate-800 tabular-nums">
                      ${formatMoney(curBudget)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">Top-Up Amount</span>
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      +${formatMoney(amt)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-primary-200 pt-2 text-sm">
                    <span className="font-semibold text-slate-800">New Budget</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      ${formatMoney(newBudget)}
                    </span>
                  </div>
                </div>
              );
            })()}

            {topUpError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-500" />
                <span>{topUpError}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">
            <button
              type="button"
              onClick={() => setTopUpModal(null)}
              disabled={topUpLoading}
              className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleTopUp}
              disabled={topUpLoading}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-secondary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {topUpLoading && <RefreshCw size={15} className="animate-spin" />}
              {topUpLoading ? "Processing..." : "Confirm Top Up"}
            </button>
          </div>
        </ModalFrame>
      )}

      {/* History modal */}
      {historyModal && (
        <ModalFrame
          onClose={() => setHistoryModal(null)}
          labelledBy="history-modal-title"
          className="max-w-4xl"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary">
                  <History size={17} />
                </span>
                <h2 id="history-modal-title" className="text-base font-semibold text-slate-900 sm:text-lg">
                  Transaction History
                </h2>
              </div>
              <p className="mt-1 truncate pl-10 text-xs text-slate-500">
                {historyModal.metaAccountName || historyModal.name}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setHistoryModal(null)}
              aria-label="Close modal"
              className="shrink-0 rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            {historyLoading ? (
              <div className="space-y-3 animate-pulse">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-4 rounded-xl border border-slate-100 p-3.5">
                    <div className="h-4 w-20 rounded bg-slate-200" />
                    <div className="h-4 w-20 rounded bg-slate-100" />
                    <div className="h-4 w-20 rounded bg-slate-200" />
                    <div className="h-4 flex-1 rounded bg-slate-100" />
                    <div className="h-5 w-16 rounded-full bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : historyData.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <History size={22} />
                </span>
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  No top-up history found
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Completed top-ups for this account will be recorded here.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile History Cards (< md) */}
                <div className="space-y-3 md:hidden">
                  {historyData.map((h) => (
                    <article
                      key={h._id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-emerald-700 tabular-nums">
                          +${formatMoney(h.topUpAmount)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                          Success
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                        <div>
                          <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                            Previous
                          </span>
                          <span className="font-semibold text-slate-700 tabular-nums">
                            ${formatMoney(h.previousBudget)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                            New Budget
                          </span>
                          <span className="font-semibold text-slate-900 tabular-nums">
                            ${formatMoney(h.newBudget)}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>{formatDateTime(h.date)}</span>
                        <span className="font-mono text-slate-400">
                          #{String(h.transactionId).slice(-8)}
                        </span>
                      </div>
                      {h.performedBy && (
                        <p className="truncate border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                          By: <span className="font-medium text-slate-700">{h.performedBy}</span>
                        </p>
                      )}
                    </article>
                  ))}
                </div>

                {/* Desktop History Table (md+) */}
                <div className="hidden overflow-hidden rounded-xl border border-slate-200 md:block">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                          <th className="whitespace-nowrap px-4 py-3 text-right">Previous Budget</th>
                          <th className="whitespace-nowrap px-4 py-3 text-right">Top-Up Amount</th>
                          <th className="whitespace-nowrap px-4 py-3 text-right">New Budget</th>
                          <th className="whitespace-nowrap px-4 py-3">Date &amp; Time</th>
                          <th className="whitespace-nowrap px-4 py-3">Transaction ID</th>
                          <th className="whitespace-nowrap px-4 py-3 text-center">Status</th>
                          <th className="whitespace-nowrap px-4 py-3">Performed By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {historyData.map((h) => (
                          <tr key={h._id} className="transition-colors hover:bg-slate-50/70">
                            <td className="whitespace-nowrap px-4 py-3 text-right text-slate-600 tabular-nums">
                              ${formatMoney(h.previousBudget)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-emerald-700 tabular-nums">
                              +${formatMoney(h.topUpAmount)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                              ${formatMoney(h.newBudget)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                              {formatDateTime(h.date)}
                            </td>
                            <td
                              className="max-w-[140px] truncate px-4 py-3 font-mono text-xs text-slate-500"
                              title={String(h.transactionId)}
                            >
                              {String(h.transactionId).slice(-8)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-center">
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                                Success
                              </span>
                            </td>
                            <td className="max-w-[180px] truncate px-4 py-3 text-xs text-slate-600">
                              {h.performedBy}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-end border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 sm:px-6 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryModal(null)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        </ModalFrame>
      )}
    </div>
  );
}
