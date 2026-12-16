"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useAdmin } from "../components/AdminProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import Pagination from "@/app/Component/Pagination";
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
  const label = metaStatusLabel || (status === "active" ? "Active" : status === "disabled" ? "Disabled" : "Paused");
  const isActive = status === "active";
  const isDisabled = status === "disabled";
  return (
    <span className={`px-2.5 py-0.5 text-xs font-medium rounded-full ${isActive ? "bg-emerald-50 text-emerald-700" : isDisabled ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
      {label}
    </span>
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

  useEffect(() => { setPage(1); }, [search]);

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
  const error = adAccountsQuery.error ? (adAccountsQuery.error.message || "Failed to load data") : "";
  const lastRefreshedAt = adAccountsQuery.dataUpdatedAt ? new Date(adAccountsQuery.dataUpdatedAt) : null;

  const { syncing: metaSyncing, syncError: metaSyncError } = useAdAccountRealtime({
    uid: user?.uid || profile?.uid || undefined,
    queryClient,
    queryKey: ["admin", "ad-accounts", "list", user?.uid || ""],
  });

  const filteredAccounts = useMemo(() => {
    if (!search) return adAccounts;
    const q = search.toLowerCase();
    return adAccounts.filter((a) =>
      (a.metaAccountName || a.name || "")?.toLowerCase().includes(q)
        || (a.metaAccountId || a.accountId || "")?.toLowerCase().includes(q)
        || (a.email || "")?.toLowerCase().includes(q)
    );
  }, [adAccounts, search]);

  const totalPages = Math.ceil(filteredAccounts.length / ITEMS_PER_PAGE);
  const paginatedAccounts = filteredAccounts.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return "0.00";
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const { totalBudget, totalSpent } = useMemo(() => {
    let budget = 0;
    let spent = 0;
    for (const a of adAccounts) {
      budget += Number(a.metaSpendCap || a.spendCap || 0);
      spent += a.metaStatus != null ? Number(a.metaAmountSpent || 0) : Number(a.spent || 0);
    }
    return { totalBudget: budget, totalSpent: spent };
  }, [adAccounts]);

  const openTopUp = (account) => {
    setTopUpModal(account);
    setTopUpAmount("");
    setTopUpError("");
    setTopUpKey(typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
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
      const res = await authFetch("/api/admin/ad-accounts/top-up", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: topUpModal._id,
          amount,
          idempotencyKey: topUpKey,
        }),
      }, user);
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
      const res = await authFetch(`/api/user/ad-accounts/history?accountId=${account._id}`, {}, user);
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
    return (
      <div className="min-w-0 space-y-6 sm:space-y-8">
        <div className="mb-8 animate-pulse">
          <div className="h-3 w-24 bg-slate-200 rounded" />
          <div className="h-8 w-48 bg-slate-200 rounded mt-2" />
          <div className="h-4 w-64 bg-slate-200 rounded mt-2" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 mb-10">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="min-w-0 rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 shadow-sm animate-pulse">
              <div className="flex items-center justify-between">
                <div className="h-3 w-24 bg-slate-200 rounded" />
                <div className="h-9 w-9 bg-slate-200 rounded-lg" />
              </div>
              <div className="h-8 w-28 bg-slate-200 rounded mt-4" />
              <div className="h-4 w-20 bg-slate-200 rounded mt-4" />
            </div>
          ))}
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm animate-pulse">
          <div className="flex items-center justify-between mb-5">
            <div className="h-5 w-32 bg-slate-200 rounded" />
            <div className="h-10 w-48 bg-slate-200 rounded-xl" />
          </div>
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="h-4 w-1/4 bg-slate-200 rounded" />
                <div className="h-4 w-1/6 bg-slate-200 rounded" />
                <div className="h-5 w-14 bg-slate-200 rounded-full" />
                <div className="h-4 w-20 bg-slate-200 rounded" />
                <div className="h-4 w-16 bg-slate-200 rounded" />
                <div className="h-4 w-24 bg-slate-200 rounded" />
                <div className="h-8 w-24 bg-slate-200 rounded-lg ml-auto" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-semibold text-slate-500 uppercase tracking-wider">Ad Accounts TopUp</p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">Ad Accounts TopUp</h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">Top up any ad account with unlimited balance.</p>
          <div className="flex items-center gap-1 mt-2 sm:mt-0">
            {metaSyncing && <p className="text-xs text-blue-600">Syncing the latest Meta account data...</p>}
            {!metaSyncing && metaSyncError && <p className="text-xs text-amber-700">Meta sync could not complete. Showing the last successful sync.</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {metaSyncing && (
            <span className="text-xs text-blue-600">Syncing Meta data...</span>
          )}
          {!metaSyncing && metaSyncError && (
            <span className="text-xs text-amber-700">Showing last sync</span>
          )}
        </div>
      </div>

      {/* Error banner — wrapping flex row */}
      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm">
          <span className="min-w-0 flex-1 break-words">{error}</span>
        </div>
      )}

      {/* KPI summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <article className="min-w-0 rounded-xl sm:rounded-2xl border-2 border-amber-500/30 bg-white p-3 sm:p-4 lg:p-5 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full -mr-5 -mt-5" aria-hidden="true" />
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider">Admin Balance</span>
              <span className="p-2 bg-amber-50 rounded-lg text-amber-600 shrink-0">
                <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-4 break-words">Unlimited</div>
          </div>
          <div className="mt-4 text-[10px] sm:text-xs font-semibold text-amber-700 bg-amber-50 py-1.5 px-3 rounded-md w-max">No restrictions</div>
        </article>

        <article className="min-w-0 rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 shadow-sm">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Accounts</span>
              <span className="p-2 bg-purple-50 rounded-lg text-purple-600 shrink-0">
                <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 7v10c0 2.21 3.58 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.58 4 8 4s8-1.79 8-4M4 7c0-2.21 3.58-4 8 4s8 1.79 8 4m0 5c0 2.21-3.58 4-8 4s-8-1.79-8-4" /></svg>
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-4 break-words tabular-nums">{adAccounts.length} <span className="text-lg sm:text-xl text-slate-400 font-normal">Accounts</span></div>
          </div>
          <div className="mt-4 text-[10px] sm:text-xs font-medium text-purple-600 bg-purple-50/50 py-1.5 px-3 rounded-md w-max">{adAccounts.filter(a => a.status === "active").length} Active</div>
        </article>
      </div>

      {/* Accounts section */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="border-b border-slate-100 px-3 sm:px-4 py-2.5 sm:py-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
            <h3 className="text-sm sm:text-base font-bold text-slate-900">Ad Accounts</h3>
            <div className="relative w-full sm:max-w-xs shrink-0">
              <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              </span>
              <input
                type="text"
                placeholder="Search by name, account ID, or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
              />
            </div>
          </div>
        </div>

        {/* Mobile Compact Card View (< md) */}
        <div className="md:hidden divide-y divide-slate-100">
          {paginatedAccounts.map((acc) => {
            const budgetNum = Number(acc.metaSpendCap ?? acc.spendCap ?? 0);
            const spentNum = acc.metaStatus != null ? Number(acc.metaAmountSpent ?? 0) : Number(acc.spent || 0);
            const remaining = acc.remainingBalance;
            const spendPct = budgetNum > 0 ? Math.min((spentNum / budgetNum) * 100, 100) : 0;
            return (
              <article key={acc._id} className="p-3.5 space-y-2.5 cursor-pointer transition-colors hover:bg-slate-50/50">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-slate-900 truncate sm:text-sm">{acc.metaAccountName || acc.name}</p>
                    <p className="text-[10px] font-mono text-blue-600 mt-0.5 truncate sm:text-xs">ID: {(acc.metaAccountId || acc.accountId || "").replace(/^act_/, "")}</p>
                  </div>
                  <StatusBadge status={acc.status} metaStatusLabel={acc.metaStatusLabel} />
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Remaining</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {remaining == null ? "N/A" : `${acc.currency || "USD"} $${formatMoney(remaining)}`}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Budget</span>
                    <span className="font-semibold text-emerald-600 tabular-nums">$${formatMoney(budgetNum)}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Spent</span>
                    <span className="font-semibold text-slate-700 tabular-nums">$${formatMoney(spentNum)}</span>
                  </div>
                </div>
                <div className="mt-2">
                  <div className="flex items-center gap-2 mt-1">
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${spendPct > 90 ? "bg-red-500" : spendPct > 70 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${spendPct}%` }}></div>
                    </div>
                    <span className="text-[10px] text-slate-500 shrink-0">{spendPct.toFixed(0)}%</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 mt-2">
                  <div className="min-w-0 flex-1">
                    <p className="block text-[10px] text-slate-400 uppercase tracking-wide">Last Refreshed</p>
                    <p className="text-[11px] text-slate-600 truncate max-w-[120px] sm:text-xs" title={acc.lastSyncedAt ? formatDateTime(acc.lastSyncedAt) : ""}>
                      {metaSyncing ? "Syncing..." : acc.lastSyncedAt ? timeAgo(acc.lastSyncedAt) : (lastRefreshedAt ? "Cached" : "Loading...")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-1.5">
                  <button
                    onClick={() => openHistory(acc)}
                    className="flex-1 min-h-[36px] items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[10px] sm:text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                  >
                    Topup History
                  </button>
                  <button
                    onClick={() => openTopUp(acc)}
                    className="shrink-0 min-h-[36px] items-center justify-center rounded-lg px-2.5 py-1.5 bg-gradient-to-r from-orange-600 to-rose-600 text-[10px] sm:text-xs font-semibold text-white transition hover:from-orange-700 hover:to-rose-700 shadow-sm"
                  >
                    Top Up
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* Tablet & Desktop Table View (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-xs sm:text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-4 sm:px-5">Name</th>
                <th className="py-3 px-4 sm:px-5">Meta Account ID</th>
                <th className="py-3 px-4 sm:px-5">Meta Status</th>
                <th className="py-3 px-4 sm:px-5">Remaining balance</th>
                <th className="py-3 px-4 sm:px-5">Last Refreshed</th>
                <th className="py-3 px-4 sm:px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedAccounts.map((acc) => {
                const budgetNum = Number(acc.metaSpendCap ?? acc.spendCap ?? 0);
                const spentNum = acc.metaStatus != null ? Number(acc.metaAmountSpent ?? 0) : Number(acc.spent || 0);
                const remaining = acc.remainingBalance;
                const spendPct = budgetNum > 0 ? Math.min((spentNum / budgetNum) * 100, 100) : 0;
                return (
                  <tr key={acc._id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-4 pr-4 sm:px-5 font-medium text-slate-900 max-w-[220px] truncate">{acc.metaAccountName || acc.name}</td>
                    <td className="py-4 pr-4 sm:px-5 font-mono text-xs text-blue-600">ID: {(acc.metaAccountId || acc.accountId || "").replace(/^act_/, "")}</td>
                    <td className="py-4 pr-4 sm:px-5"><StatusBadge status={acc.status} metaStatusLabel={acc.metaStatusLabel} /></td>
                    <td className="py-4 pr-4 sm:px-5">
                      <div className="text-sm font-semibold text-slate-900">{remaining == null ? "N/A" : `${acc.currency || "USD"} $${formatMoney(remaining)}`} </div>
                      <div className="flex items-center gap-2 mt-1.5">
                        <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${spendPct > 90 ? "bg-red-500" : spendPct > 70 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${spendPct}%` }}></div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 pr-4 sm:px-5 text-xs text-slate-400" title={acc.lastSyncedAt ? formatDateTime(acc.lastSyncedAt) : ""}>
                      <span className="flex items-center gap-1">
                        {metaSyncing ? "Syncing..." : acc.lastSyncedAt ? timeAgo(acc.lastSyncedAt) : (lastRefreshedAt ? "Cached" : "Loading...")}
                      </span>
                    </td>
                    <td className="py-4 text-right whitespace-nowrap sm:px-5">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openHistory(acc)}
                          className="px-3 py-1.5 border border-slate-300 text-slate-600 text-xs font-semibold rounded-lg hover:bg-slate-50 transition"
                        >
                          Topup History
                        </button>
                        <button
                          onClick={() => openTopUp(acc)}
                          className="px-3 py-1.5 bg-gradient-to-r from-orange-600 to-rose-600 text-white text-xs font-semibold rounded-lg hover:from-orange-700 hover:to-rose-700 transition shadow-sm"
                        >
                          Top Up
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredAccounts.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400 text-sm">{search ? "No accounts match your search" : "No ad accounts found"}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination — responsive, wrapping */}
        <div className="border-t border-slate-100 bg-slate-50/60 px-3 sm:px-4 py-3 sm:py-3.5 rounded-b-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
            <p className="text-xs text-slate-500 tabular-nums sm:text-sm">
              Page {page} of {totalPages}
            </p>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                aria-label="Previous page"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed sm:px-3 sm:py-2 sm:text-sm"
              >
                <ChevronLeft size={14} />
                <span className="hidden sm:inline">Prev</span>
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                aria-label="Next page"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed sm:px-3 sm:py-2 sm:text-sm"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Top Up modal */}
      {topUpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-6">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4">
            <div className="flex items-center justify-between mb-5 px-6 sm:px-6 py-4 sm:py-5">
              <h2 className="text-lg font-bold text-slate-900">Top Up</h2>
              <button onClick={() => setTopUpModal(null)} className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="space-y-4 px-6 sm:px-6 py-4 sm:py-5">
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-slate-500">Account</span>
                  <span className="text-slate-900 font-medium truncate ml-4">{topUpModal.name}</span>
                </div>
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-slate-500">Current Budget</span>
                  <span className="text-slate-900 font-medium">${formatMoney(Number(topUpModal.metaSpendCap || topUpModal.spendCap || 0))}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Admin Balance</span>
                  <span className="text-amber-600 font-semibold">Unlimited</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Amount ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={topUpAmount}
                  onChange={(e) => setTopUpAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                />
              </div>

              {Number(topUpAmount) > 0 && (() => {
                const amt = Number(topUpAmount);
                const curBudget = Number(topUpModal.metaSpendCap || topUpModal.spendCap || 0);
                const newBudget = curBudget + amt;
                return (
                  <div className="bg-blue-50 rounded-xl p-4 border border-blue-100 space-y-2">
                    <p className="text-xs font-semibold text-blue-600 uppercase tracking-wider mb-2">Preview</p>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600">Current Budget</span>
                      <span className="text-slate-800 font-medium">${formatMoney(curBudget)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600">Top-Up Amount</span>
                      <span className="text-emerald-600 font-semibold">+${formatMoney(amt)}</span>
                    </div>
                    <div className="flex justify-between text-sm border-t border-blue-200 pt-2">
                      <span className="text-slate-800 font-semibold">New Budget</span>
                      <span className="text-slate-900 font-bold">${formatMoney(newBudget)}</span>
                    </div>
                  </div>
                );
              })()}

              {topUpError && <p className="text-red-600 text-sm bg-red-50 rounded-lg px-3 py-2 border border-red-200">{topUpError}</p>}

              <div className="flex items-center gap-3 pt-2">
                <button
                  onClick={() => setTopUpModal(null)}
                  className="flex-1 px-4 py-2.5 border border-slate-200 text-slate-700 text-sm font-medium rounded-xl hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  onClick={handleTopUp}
                  disabled={topUpLoading}
                  className="flex-1 px-4 py-2.5 bg-gradient-to-r from-orange-600 to-rose-600 text-white text-sm font-semibold rounded-xl hover:from-orange-700 hover:to-rose-700 transition disabled:opacity-50 shadow-sm"
                >
                  {topUpLoading ? "Processing..." : "Confirm Top Up"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* History modal */}
      {historyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-6">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl mx-4 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between px-6 sm:px-6 py-4 sm:py-5 shrink-0 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Transaction History</h2>
                <p className="text-sm text-slate-500 mt-0.5">{historyModal.name}</p>
              </div>
              <button onClick={() => setHistoryModal(null)} className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 sm:p-6">
              {historyLoading ? (
                <p className="text-slate-500 text-center py-8 text-sm">Loading history...</p>
              ) : historyData.length === 0 ? (
                <p className="text-slate-400 text-center py-8 text-sm">No top-up history found</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        <th className="py-3 px-4 sm:px-5">Previous Budget</th>
                        <th className="py-3 px-4 sm:px-5">Top-Up Amount</th>
                        <th className="py-3 px-4 sm:px-5">New Budget</th>
                        <th className="py-3 px-4 sm:px-5">Date & Time</th>
                        <th className="py-3 px-4 sm:px-5">Transaction ID</th>
                        <th className="py-3 px-4 sm:px-5">Status</th>
                        <th className="py-3 px-4 sm:px-5">Performed By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {historyData.map((h) => (
                        <tr key={h._id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3 px-4 sm:px-5">${formatMoney(h.previousBudget)}</td>
                          <td className="py-3 px-4 sm:px-5 text-emerald-600 font-medium">+${formatMoney(h.topUpAmount)}</td>
                          <td className="py-3 px-4 sm:px-5 font-medium">${formatMoney(h.newBudget)}</td>
                          <td className="py-3 px-4 sm:px-5 text-xs text-slate-500">{formatDateTime(h.date)}</td>
                          <td className="py-3 px-4 sm:px-5 text-xs font-mono text-slate-400 truncate max-w-[120px]">{String(h.transactionId).slice(-8)}</td>
                          <td className="py-3 px-4 sm:px-5">
                            <span className="px-2 py-0.5 text-xs font-medium bg-emerald-50 text-emerald-700 rounded-full">Success</span>
                          </td>
                          <td className="py-3 px-4 sm:px-5 text-xs text-slate-500 truncate">{h.performedBy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="px-6 sm:px-6 py-3 sm:py-4 border-t border-slate-200 shrink-0 flex justify-end">
              <button
                onClick={() => setHistoryModal(null)}
                className="px-4 py-2 border border-slate-200 text-slate-700 text-sm font-medium rounded-xl hover:bg-slate-50 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
