"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  History,
  Info,
  RefreshCw,
  Search,
} from "lucide-react";
import { formatDate, formatTime } from "@/lib/dateFormat";

const PAGE_SIZE = 20;

function formatMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getUsername(email) {
  if (!email) return "Unknown user";
  if (email.includes("@")) return email.split("@")[0];
  return email;
}

function RefundVerificationsSkeleton() {
  return (
    <div className="space-y-4" aria-label="Loading refund verifications">
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="md:hidden divide-y divide-slate-100">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="animate-pulse space-y-2.5 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1.5">
                  <div className="h-4 w-32 rounded bg-slate-200" />
                  <div className="h-3 w-40 rounded bg-slate-200" />
                </div>
                <div className="h-6 w-20 rounded-lg bg-slate-200" />
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2">
                {Array.from({ length: 3 }).map((_, j) => (
                  <div key={j}>
                    <div className="mb-0.5 h-2.5 w-12 rounded bg-slate-200" />
                    <div className="h-4 w-16 rounded bg-slate-200" />
                  </div>
                ))}
              </div>
              <div className="h-3 w-3/4 rounded bg-slate-200" />
            </div>
          ))}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[980px] border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Balance Before</th>
                <th className="px-4 py-3 text-right">Balance After</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td className="px-4 py-3"><div className="h-4 w-24 rounded bg-slate-200" /></td>
                  <td className="px-4 py-3"><div className="h-4 w-28 rounded bg-slate-200" /></td>
                  <td className="px-4 py-3"><div className="ml-auto h-4 w-20 rounded bg-slate-200" /></td>
                  <td className="px-4 py-3"><div className="ml-auto h-4 w-20 rounded bg-slate-200" /></td>
                  <td className="px-4 py-3"><div className="ml-auto h-4 w-20 rounded bg-slate-200" /></td>
                  <td className="px-4 py-3"><div className="h-4 w-24 rounded bg-slate-200" /></td>
                  <td className="px-4 py-3"><div className="h-4 w-40 rounded bg-slate-200" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-xl border-t border-slate-100 bg-slate-50/60 px-3.5 py-2.5 sm:px-4 sm:py-3">
          <div className="h-4 w-44 animate-pulse rounded bg-slate-200" />
          <div className="flex items-center gap-1.5">
            <div className="h-7 w-7 animate-pulse rounded-lg bg-slate-200" />
            <div className="h-7 w-20 animate-pulse rounded-lg bg-slate-200" />
            <div className="h-7 w-7 animate-pulse rounded-lg bg-slate-200" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminRefundVerificationsPage() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Debounce search so typing does not fire a request per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const logsQuery = useQuery({
    queryKey: ["admin", "refund-verifications", { page, search }],
    queryFn: async () => {
      const params = new URLSearchParams({
        type: "refund",
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (search) params.set("search", search);

      const res = await fetch(`/api/admin/balance-logs?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to load refund verifications.");
      }
      return {
        logs: data.logs || [],
        total: Number(data.total || 0),
        totalPages: Math.max(1, Number(data.totalPages || 1)),
      };
    },
    placeholderData: (previousData) => previousData,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const logs = logsQuery.data?.logs ?? [];
  const total = logsQuery.data?.total ?? 0;
  const totalPages = logsQuery.data?.totalPages ?? 1;
  const loading = logsQuery.isLoading;
  const refreshing = logsQuery.isFetching && !logsQuery.isLoading;
  const error = logsQuery.isError
    ? logsQuery.error?.message || "Failed to load refund verifications."
    : "";
  const lastLoadedAt = logsQuery.dataUpdatedAt
    ? new Date(logsQuery.dataUpdatedAt)
    : null;

  const goToPage = (nextPage) => {
    setPage(Math.min(Math.max(1, nextPage), totalPages));
  };

  const handleSearchChange = (value) => {
    setSearchInput(value);
    setPage(1);
  };

  const clearSearch = () => {
    setSearchInput("");
    setSearch("");
    setPage(1);
  };

  const isFirstLoad = loading && logs.length === 0 && !error;
  const safePage = Math.min(Math.max(1, page), totalPages);
  const rangeStart = total === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, total);

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary">
            Verification
          </p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Refund Verifications
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:mt-1 sm:text-sm">
            Refund balance transactions recorded across all users.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {lastLoadedAt ? (
            <span className="hidden items-center rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-500 tabular-nums sm:inline-flex">
              Updated {formatTime(lastLoadedAt)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => logsQuery.refetch()}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 sm:gap-2 sm:px-4 sm:py-2"
            aria-label="Refresh refund verifications"
          >
            <RefreshCw size={14} className={loading || refreshing ? "animate-spin" : ""} />
            {loading || refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-xs text-slate-500 shadow-sm sm:items-center sm:px-4">
        <Info size={15} className="mt-0.5 shrink-0 text-slate-400 sm:mt-0" />
        <p className="min-w-0">
          Refund records are pulled from balance-log entries with type{" "}
          <span className="font-semibold text-slate-700">refund</span>. A dedicated refund
          request approval queue is not configured yet.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search user, description, reference..."
            aria-label="Search refund verifications"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-9 text-xs text-slate-800 outline-none placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
          />
          {searchInput ? (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-sm text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ✕
            </button>
          ) : null}
        </div>

        {!isFirstLoad && (!error || total > 0) ? (
          <p className="text-xs text-slate-500 tabular-nums">
            {total > 0
              ? `Showing ${rangeStart}–${rangeEnd} of ${total.toLocaleString()} refund${total === 1 ? "" : "s"}`
              : "No refund records"}
          </p>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span className="flex min-w-0 items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span className="break-words">{error}</span>
          </span>
          <button
            type="button"
            onClick={() => logsQuery.refetch()}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : null}

      {isFirstLoad ? (
        <RefundVerificationsSkeleton />
      ) : !error || logs.length > 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          {logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <History size={22} />
              </span>
              <h2 className="mt-3 text-sm font-semibold text-slate-800">
                {search ? "No refund records match your search" : "No refund verifications found"}
              </h2>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                {search
                  ? "Try a different user, description, or reference ID."
                  : "Refund entries will appear here once a refund transaction is recorded in balance logs."}
              </p>
              {search ? (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="mt-4 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Clear search
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="divide-y divide-slate-100 md:hidden">
                {logs.map((log, i) => {
                  const logId = log._id || i;
                  const amount = Math.abs(Number(log.amount || 0));
                  const isCredit = Number(log.amount || 0) > 0;
                  const updatedAt = log.createdAt || log.updatedAt;
                  return (
                    <article key={logId} className="space-y-2.5 p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-teal-50 text-teal-700">
                            <History size={12} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-semibold text-slate-900">
                              {getUsername(log.email)}
                            </p>
                            <p className="truncate text-[11px] text-slate-400">{log.email || "—"}</p>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                              <span>{formatDate(updatedAt)}</span>
                              <span className="text-slate-300">{formatTime(updatedAt)}</span>
                            </div>
                          </div>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center rounded-lg px-2 py-1 text-[11px] font-semibold tabular-nums ${
                            isCredit
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {isCredit ? "+" : "−"}${formatMoney(amount)}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                        <div>
                          <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                            Before
                          </span>
                          <span className="font-semibold text-slate-900 tabular-nums">
                            ${formatMoney(log.balanceBefore)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                            After
                          </span>
                          <span className="font-semibold text-slate-900 tabular-nums">
                            ${formatMoney(log.balanceAfter)}
                          </span>
                        </div>
                        <div className="min-w-0 text-right">
                          <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                            Reference
                          </span>
                          <span
                            className="block truncate font-mono text-[11px] font-medium text-slate-700"
                            title={log.referenceId || undefined}
                          >
                            {log.referenceId || "—"}
                          </span>
                        </div>
                      </div>

                      {log.description ? (
                        <p className="break-words text-[12px] text-slate-600">{log.description}</p>
                      ) : null}
                    </article>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[980px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-400">
                      <th className="whitespace-nowrap px-4 py-3">Date</th>
                      <th className="whitespace-nowrap px-4 py-3">User</th>
                      <th className="whitespace-nowrap px-4 py-3 text-right">Amount</th>
                      <th className="whitespace-nowrap px-4 py-3 text-right">Balance Before</th>
                      <th className="whitespace-nowrap px-4 py-3 text-right">Balance After</th>
                      <th className="whitespace-nowrap px-4 py-3">Reference</th>
                      <th className="min-w-[240px] px-4 py-3">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {logs.map((log, i) => {
                      const logId = log._id || i;
                      const amount = Math.abs(Number(log.amount || 0));
                      const isCredit = Number(log.amount || 0) > 0;
                      const updatedAt = log.createdAt || log.updatedAt;
                      return (
                        <tr key={logId} className="transition-colors hover:bg-slate-50/40">
                          <td className="whitespace-nowrap px-4 py-3 align-top text-xs text-slate-400">
                            <div>{formatDate(updatedAt)}</div>
                            <div className="text-slate-300">{formatTime(updatedAt)}</div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="text-xs font-medium text-slate-700">
                              {getUsername(log.email)}
                            </div>
                            <div className="max-w-[220px] truncate text-xs text-slate-400">
                              {log.email || "—"}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right align-top font-medium tabular-nums">
                            <span className={isCredit ? "text-emerald-600" : "text-red-600"}>
                              {isCredit ? "+" : "−"}${formatMoney(amount)}
                            </span>
                            <span className="ml-2 inline-flex rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700">
                              Refund
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right align-top tabular-nums text-slate-700">
                            ${formatMoney(log.balanceBefore)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right align-top tabular-nums text-slate-700">
                            ${formatMoney(log.balanceAfter)}
                          </td>
                          <td className="max-w-[180px] truncate px-4 py-3 align-top font-mono text-xs text-slate-600">
                            {log.referenceId || <span className="font-sans text-slate-300">—</span>}
                          </td>
                          <td className="max-w-[360px] whitespace-normal break-words px-4 py-3 align-top text-xs text-slate-500">
                            {log.description || <span className="text-slate-300">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {total > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-xl border-t border-slate-100 bg-slate-50/60 px-3.5 py-2.5 sm:px-4 sm:py-3">
                  <p className="text-xs text-slate-500 tabular-nums">
                    Showing {rangeStart}–{rangeEnd} of {total.toLocaleString()} refund
                    {total === 1 ? "" : "s"}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage <= 1 || refreshing}
                      onClick={() => goToPage(safePage - 1)}
                      aria-label="Previous page of refund verifications"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <ChevronLeft size={14} />
                      <span className="hidden sm:inline">Prev</span>
                    </button>
                    <span className="px-2 text-xs font-semibold text-slate-700 tabular-nums">
                      Page {safePage} of {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages || refreshing}
                      onClick={() => goToPage(safePage + 1)}
                      aria-label="Next page of refund verifications"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span className="hidden sm:inline">Next</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
