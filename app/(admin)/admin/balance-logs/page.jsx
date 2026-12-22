"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, RefreshCw, Search } from "lucide-react";
import { formatDate, formatTime } from "@/lib/dateFormat";
import { HighlightedName, HighlightedGroupNo } from "@/app/Component/UserIdentity";

const TYPE_LABELS = {
  ad_account_topup: "Ad Account Topup",
  admin: "Manual Balance Push",
  deposit: "Deposit",
};

const TYPE_FILTERS = [
  { value: "all", label: "All" },
  { value: "ad_account_topup", label: "Ad Account Topup" },
  { value: "admin", label: "Manual Balance Push" },
  // { value: "deposit", label: "Deposit" },
];

function getTypeLabel(type) {
  return TYPE_LABELS[type] || type;
}

function getTypeStyle(type) {
  if (type === "ad_account_topup") return "bg-blue-50 text-blue-700";
  if (type === "admin") return "bg-amber-50 text-amber-700";
  if (type === "deposit") return "bg-emerald-50 text-emerald-700";
  return "bg-slate-50 text-slate-700";
}

function getUsername(email) {
  if (!email) return "";
  if (email.includes("@")) return email.split("@")[0];
  return email;
}

function formatMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function BalanceLogsSkeleton() {
  return (
    <div className="space-y-5 sm:space-y-6" aria-label="Loading balance logs">
      {/* Header skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
        </div>
        <div className="h-10 w-24 bg-slate-200 rounded-xl animate-pulse shrink-0" />
      </div>

      {/* Filter tabs skeleton */}
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-9 px-4 rounded-lg bg-slate-200 animate-pulse" />
        ))}
      </div>

      {/* Table/Card container skeleton */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        {/* Mobile cards skeleton */}
        <div className="md:hidden divide-y divide-slate-100">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="p-3.5 space-y-2.5 animate-pulse">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  <div className="h-4 w-4 rounded bg-slate-200 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="h-4 w-40 bg-slate-200 rounded" />
                    <div className="mt-1 h-3 w-24 bg-slate-200 rounded" />
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <div className="h-8 w-20 bg-slate-200 rounded-lg" />
                  <div className="h-8 w-8 bg-slate-200 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2">
                {Array.from({ length: 3 }).map((_, j) => (
                  <div key={j}>
                    <div className="h-2.5 w-16 bg-slate-200 rounded mb-0.5" />
                    <div className="h-4 w-20 bg-slate-200 rounded" />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="h-1.5 w-full bg-slate-200 rounded-full" />
                  <div className="mt-1 h-2.5 w-28 bg-slate-200 rounded" />
                </div>
                <div className="h-4 w-24 bg-slate-200 rounded shrink-0" />
              </div>
            </div>
          ))}
        </div>

        {/* Desktop table skeleton */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Balance Before</th>
                <th className="py-3 px-4">Balance After</th>
                <th className="py-3 px-4">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td className="py-3 px-4"><div className="h-4 w-24 bg-slate-200 rounded" /></td>
                  <td className="py-3 px-4"><div className="h-4 w-28 bg-slate-200 rounded" /></td>
                  <td className="py-3 px-4"><div className="h-5 w-24 bg-slate-200 rounded-full" /></td>
                  <td className="py-3 px-4"><div className="h-4 w-20 bg-slate-200 rounded" /></td>
                  <td className="py-3 px-4"><div className="h-4 w-20 bg-slate-200 rounded" /></td>
                  <td className="py-3 px-4"><div className="h-4 w-24 bg-slate-200 rounded" /></td>
                  <td className="py-3 px-4"><div className="h-4 w-40 bg-slate-200 rounded" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination skeleton */}
        <div className="border-t border-slate-100 bg-slate-50/60 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-b-xl flex flex-wrap items-center justify-between gap-2">
          <div className="h-4 w-40 bg-slate-200 rounded animate-pulse" />
          <div className="flex items-center gap-1.5">
            <div className="h-7 w-7 rounded-lg bg-slate-200 animate-pulse" />
            <div className="h-7 w-20 bg-slate-200 rounded-lg animate-pulse" />
            <div className="h-7 w-7 rounded-lg bg-slate-200 animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminBalanceLogsPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [lastLoadedAt, setLastLoadedAt] = useState(null);

  const PAGE_SIZE = 50;

  const loadLogs = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        type: filter,
        page: page.toString(),
        limit: PAGE_SIZE.toString(),
      });
      if (search) params.append("search", search);

      const res = await fetch(`/api/admin/balance-logs?${params.toString()}`);
      const data = await res.json();
      if (data.success) {
        setLogs(data.logs || []);
        setTotalPages(data.totalPages || 1);
        setLastLoadedAt(new Date());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, [filter, page, search]);

  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
  };

  const handleFilterChange = (value) => {
    setFilter(value);
    setPage(1);
  };

  const handleRefresh = () => {
    loadLogs();
  };

  const filteredLogs = logs;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Balance Logs</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 sm:mt-1">Transaction history across all users</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {lastLoadedAt ? (
            <span className="hidden sm:inline-flex items-center rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-500 tabular-nums">
              Updated {formatTime(lastLoadedAt)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
            aria-label="Refresh balance logs"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative w-full sm:min-w-[240px] sm:flex-1 sm:max-w-md">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search user, description..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 outline-none placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
            aria-label="Search balance logs"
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

        <div className="inline-flex w-full sm:w-max items-center rounded-lg border border-slate-200 bg-white p-0.5">
          {TYPE_FILTERS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => handleFilterChange(t.value)}
              className={`flex-1 sm:flex-initial rounded-md px-3 sm:px-3.5 py-1.5 text-xs font-semibold transition text-center capitalize ${
                filter === t.value
                  ? "bg-[#EA580C] text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Data Table / Cards */}
      {loading ? (
        <BalanceLogsSkeleton />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          {/* Mobile Compact Card View (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {filteredLogs.length === 0 ? (
              <div className="px-4 py-12 text-center text-sm text-slate-400">No balance logs found</div>
            ) : (
              filteredLogs.map((log, i) => {
                const logId = log._id || i;
                const amount = Math.abs(log.amount);
                const isCredit = log.amount > 0;
                return (
                  <article key={logId} className="p-3.5 space-y-2.5">
                    {/* Header row: Date/Type on left, Amount on right */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2">
                        <span
                          className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded"
                          style={{ backgroundColor: getTypeStyle(log.type).split(" ")[0].replace("bg-", "") + "15" }}
                        >
                          <span className="h-2 w-2 rounded" style={{ backgroundColor: getTypeStyle(log.type).split(" ")[0].replace("bg-", "") }} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-slate-900">{getTypeLabel(log.type)}</p>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                            <span>{formatDate(log.createdAt)}</span>
                            <span className="text-slate-300">{formatTime(log.createdAt)}</span>
                            <HighlightedName name={getUsername(log.email)} className="text-[11px] leading-4 font-mono" />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`inline-flex items-center rounded-lg px-2 py-1 text-[11px] font-semibold tabular-nums ${isCredit ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}
                        >
                          {isCredit ? "+" : "−"}${formatMoney(amount)}
                        </span>
                      </div>
                    </div>

                    {/* Summary strip: Balance Before, Balance After, Type badge */}
                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Before</span>
                        <span className="font-semibold text-slate-900 tabular-nums">${formatMoney(log.balanceBefore)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">After</span>
                        <span className="font-semibold text-slate-900 tabular-nums">${formatMoney(log.balanceAfter)}</span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Type</span>
                        <span className={`inline-flex items-center gap-1 font-medium px-1.5 py-0.5 rounded-full text-[10px] ${getTypeStyle(log.type)}`}>
                          {getTypeLabel(log.type)}
                        </span>
                      </div>
                    </div>

                    {/* Description */}
                    {log.description && (
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-[12px] text-slate-600 break-words">{log.description}</p>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>

          {/* Tablet & Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left">
              <thead>
                <tr className="bg-slate-50 text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                  <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">User</th>
                  <th className="py-3 px-4 whitespace-nowrap">Type</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Balance Before</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Balance After</th>
                  <th className="py-3 px-4 min-w-[250px]">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-400">No balance logs found</td>
                  </tr>
                ) : (
                  filteredLogs.map((log, i) => {
                    const logId = log._id || i;
                    const amount = Math.abs(log.amount);
                    const isCredit = log.amount > 0;
                    return (
                      <tr key={logId} className="hover:bg-slate-50/40 transition-colors">
                        <td className="py-3 px-4 text-xs text-slate-400 align-top whitespace-nowrap">
                          <div>{formatDate(log.createdAt)}</div>
                          <div className="text-slate-300">{formatTime(log.createdAt)}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 align-top whitespace-nowrap"><HighlightedName name={getUsername(log.email)} className="text-[11px] leading-4 font-mono" /></td>
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getTypeStyle(log.type)}`}>
                            {getTypeLabel(log.type)}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-medium align-top text-right whitespace-nowrap tabular-nums">
                          <span className={isCredit ? "text-emerald-600" : "text-red-600"}>
                            {isCredit ? "+" : "−"}${formatMoney(amount)}
                          </span>
                        </td>
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap tabular-nums">${formatMoney(log.balanceBefore)}</td>
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap tabular-nums">${formatMoney(log.balanceAfter)}</td>
                        <td className="py-3 px-4 text-xs text-slate-500 align-top min-w-[250px] max-w-[400px] whitespace-normal break-words">
                          {log.description || <span className="text-slate-300">—</span>}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {totalPages > 1 && (
            <div className="border-t border-slate-100 bg-slate-50/60 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-b-xl flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500 tabular-nums">
                Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, (page - 1) * PAGE_SIZE + filteredLogs.length)} of {totalPages * PAGE_SIZE > 0 ? totalPages * PAGE_SIZE : filteredLogs.length} logs
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page of balance logs"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <ChevronLeft size={14} />
                  <span className="hidden sm:inline">Prev</span>
                </button>
                <span className="px-2 text-xs font-semibold text-slate-700 tabular-nums">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page of balance logs"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span className="hidden sm:inline">Next</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}