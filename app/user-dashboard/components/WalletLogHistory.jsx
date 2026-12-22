"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, History, Info, Receipt, RotateCcw } from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import useSSE from "@/app/Component/Hooks/useSSE";
import { formatDate, formatDateTime } from "@/lib/dateFormat";
import { useUserCurrency } from "./UserCurrencyProvider";
import { formatAmount, formatUsd, usdToUsdt } from "@/lib/currency";

const PAGE_SIZE = 20;

function formatMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function toDateInput(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      <td className="px-4 py-3 sm:px-6 sm:py-3.5"><div className="h-3 w-28 rounded bg-slate-200" /></td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5"><div className="h-3 w-40 rounded bg-slate-200" /></td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5"><div className="h-5 w-16 rounded-full bg-slate-200" /></td>
      <td className="px-4 py-3 text-right sm:px-6 sm:py-3.5"><div className="ml-auto h-4 w-16 rounded bg-slate-200" /></td>
      <td className="px-4 py-3 text-right sm:px-6 sm:py-3.5"><div className="ml-auto h-4 w-16 rounded bg-slate-200" /></td>
      <td className="hidden px-4 py-3 md:table-cell sm:px-6 sm:py-3.5"><div className="h-3 w-24 rounded bg-slate-200" /></td>
    </tr>
  );
}

function SkeletonCard() {
  return (
    <article className="animate-pulse space-y-2.5 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="h-3 w-28 rounded bg-slate-200" />
        <div className="h-5 w-16 rounded-full bg-slate-200" />
      </div>
      <div className="h-4 w-24 rounded bg-slate-200" />
      <div className="h-3 w-2/3 rounded bg-slate-200" />
    </article>
  );
}

function StatCard({ icon: Icon, iconClass, label, value, note, valueClass = "text-slate-900", loading }) {
  return (
    <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4 lg:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[10px] font-semibold uppercase leading-tight tracking-wider text-slate-400 line-clamp-2 sm:text-xs" title={label}>{label}</p>
        <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 ${iconClass}`}>
          <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" aria-hidden="true" />
        </span>
      </div>
      {loading ? (
        <div className="mt-3 h-6 w-24 animate-pulse rounded bg-slate-200 sm:h-7" />
      ) : (
        <p className={`mt-2 break-words text-base font-bold tabular-nums sm:mt-3 sm:text-xl lg:text-2xl ${valueClass}`}>{value}</p>
      )}
      <p className="mt-1.5 truncate text-[10px] font-medium text-slate-500 sm:mt-2 sm:text-xs">{note}</p>
    </article>
  );
}

export default function WalletLogHistory({
  eyebrow = "Wallet",
  title,
  subtitle,
  type,
  badgeLabel,
  badgeClass = "bg-slate-100 text-slate-600",
  totalLabel,
  monthLabel,
  countLabel,
  lastLabel,
  totalIcon: TotalIcon = type === "refund" ? RotateCcw : Receipt,
  totalIconClass = type === "refund" ? "bg-teal-50 text-teal-600" : "bg-amber-50 text-amber-600",
  infoText,
  emptyTitle,
  emptyText,
}) {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const uid = user?.uid;
  const { dashboard, isLoading: currencyLoading, isGlobal, usdtRate, conversionLabel } = useUserCurrency();
  const [page, setPage] = useState(1);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const now = new Date();
  const monthName = now.toLocaleString("en-US", { month: "long" });
  const monthStart = toDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
  const today = toDateInput(now);

  const logsQuery = useQuery({
    queryKey: ["user", "wallet-history-logs", uid, type, page, startDate, endDate],
    queryFn: async () => {
      const params = new URLSearchParams({ uid, type, page: String(page), limit: String(PAGE_SIZE) });
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      const res = await fetch(`/api/user/balance-logs?${params}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load history.");
      return data;
    },
    enabled: Boolean(uid),
  });

  const summaryQuery = useQuery({
    queryKey: ["user", "wallet-history-summary", uid, type, startDate, endDate],
    queryFn: async () => {
      const params = new URLSearchParams({ uid, type, page: "1", limit: "1" });
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      const res = await fetch(`/api/user/balance-logs?${params}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load summary.");
      return {
        total: Number(data.total || 0),
        totalAmount: Number(data.summary?.totalAmount || 0),
        latest: data.logs?.[0] || null,
      };
    },
    enabled: Boolean(uid),
  });

  const monthQuery = useQuery({
    queryKey: ["user", "wallet-history-month", uid, type, monthStart, today],
    queryFn: async () => {
      const params = new URLSearchParams({
        uid,
        type,
        page: "1",
        limit: "1",
        startDate: monthStart,
        endDate: today,
      });
      const res = await fetch(`/api/user/balance-logs?${params}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load monthly summary.");
      return Number(data.summary?.totalAmount || 0);
    },
    enabled: Boolean(uid),
  });

  useSSE({
    uid,
    onEvent: (eventType) => {
      if (eventType !== "balance") return;
      queryClient.invalidateQueries({ queryKey: ["user", "wallet-history-logs"] });
      queryClient.invalidateQueries({ queryKey: ["user", "wallet-history-summary"] });
      queryClient.invalidateQueries({ queryKey: ["user", "wallet-history-month"] });
    },
  });

  const logs = logsQuery.data?.logs || [];
  const total = Number(logsQuery.data?.total || 0);
  const totalPages = Number(logsQuery.data?.totalPages || 1);
  const safePage = Math.min(Math.max(page, 1), Math.max(totalPages, 1));
  const shownStart = total === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const shownEnd = Math.min(safePage * PAGE_SIZE, total);
  const error = logsQuery.error?.message || summaryQuery.error?.message || monthQuery.error?.message || "";
  const loadingLogs = logsQuery.isLoading;
  const loadingStats = summaryQuery.isLoading || monthQuery.isLoading;
  const hasFilters = Boolean(startDate || endDate);
  const totalAmount = summaryQuery.data?.totalAmount || 0;
  const monthAmount = monthQuery.data || 0;
  const totalCount = summaryQuery.data?.total ?? total;
  const latest = summaryQuery.data?.latest || null;

  const formatDisplayValue = (usd) => {
    const value = Number(usd || 0);
    if (isGlobal) return `${formatAmount(usdToUsdt(value, usdtRate))} USDT`;
    return `$${formatMoney(value)}`;
  };
  const usdHintSuffix = (usd) => {
    if (!isGlobal) return "";
    return ` · ≈ ${formatUsd(Number(usd || 0))} USD`;
  };

  const retryAll = () => {
    logsQuery.refetch();
    summaryQuery.refetch();
    monthQuery.refetch();
  };

  const selectDate = (setter, value) => {
    setter(value);
    setPage(1);
  };

  if (authLoading || (currencyLoading && !dashboard)) {
    return <div className="py-10 font-medium text-slate-600">Loading {title?.toLowerCase()}...</div>;
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 sm:text-sm">{eyebrow}</p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl lg:text-3xl">{title}</h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">{subtitle}</p>
          {isGlobal && (
            <p className="mt-1.5 inline-flex flex-wrap items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              USDT Account · {conversionLabel}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="history-from-date" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">From</label>
            <input
              id="history-from-date"
              type="date"
              value={startDate}
              max={endDate || today}
              onChange={(e) => selectDate(setStartDate, e.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 sm:text-sm"
            />
          </div>
          <div>
            <label htmlFor="history-to-date" className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">To</label>
            <input
              id="history-to-date"
              type="date"
              value={endDate}
              min={startDate || undefined}
              max={today}
              onChange={(e) => selectDate(setEndDate, e.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 sm:text-sm"
            />
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={() => { setStartDate(""); setEndDate(""); setPage(1); }}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-200"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {infoText && (
        <div className="flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-3 text-xs text-blue-800 sm:text-sm">
          <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0">{infoText}</p>
        </div>
      )}

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm">
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button type="button" onClick={retryAll}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4 lg:gap-5">
        <StatCard
          icon={TotalIcon}
          iconClass={totalIconClass}
          label={totalLabel}
          value={formatDisplayValue(totalAmount)}
          note={`${hasFilters ? "Filtered by selected dates" : "All time"}${usdHintSuffix(totalAmount)}`}
          loading={loadingStats}
        />
        <StatCard
          icon={CalendarDays}
          iconClass="bg-orange-50 text-orange-600"
          label={`${monthLabel} (${monthName})`}
          value={formatDisplayValue(monthAmount)}
          note={`Current month (${monthName})${usdHintSuffix(monthAmount)}`}
          valueClass="text-orange-700"
          loading={monthQuery.isLoading}
        />
        <StatCard
          icon={History}
          iconClass="bg-slate-100 text-slate-600"
          label={countLabel}
          value={totalCount.toLocaleString()}
          note={hasFilters ? "Matching date filters" : "All records"}
          loading={summaryQuery.isLoading}
        />
        <StatCard
          icon={Receipt}
          iconClass="bg-emerald-50 text-emerald-600"
          label={lastLabel}
          value={latest ? formatDate(latest.createdAt) : "—"}
          note={
            latest
              ? `Latest: ${formatDisplayValue(latest.amount)}${usdHintSuffix(latest.amount)}`
              : "No records yet"
          }
          loading={summaryQuery.isLoading}
        />
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-6 sm:py-3.5">
          <p className="text-xs text-slate-500 sm:text-sm">
            {loadingLogs ? "Loading transactions..." : `Showing ${shownStart}–${shownEnd} of ${total.toLocaleString()} ${total === 1 ? "entry" : "entries"}`}
          </p>
        </div>

        {/* Mobile Card View (< md) */}
        <div className="divide-y divide-slate-100 md:hidden">
          {loadingLogs ? (
            Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)
          ) : logs.length === 0 ? (
            <div className="px-4 py-10 text-center text-slate-500">
              <p className="text-sm font-semibold text-slate-700">{emptyTitle}</p>
              <p className="mt-1 text-xs text-slate-500">{emptyText}</p>
            </div>
          ) : (
            logs.map((log) => {
              const amount = Number(log.amount || 0);
              const isPositive = amount >= 0;
              return (
                <article key={log._id} className="space-y-2.5 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-slate-500">{formatDateTime(log.createdAt)}</p>
                    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}>{badgeLabel}</span>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className={`font-bold tabular-nums ${isPositive ? "text-emerald-600" : "text-red-600"}`}>
                        {isGlobal
                          ? `${isPositive ? "+" : "-"}${formatAmount(usdToUsdt(Math.abs(amount), usdtRate))} USDT`
                          : `${isPositive ? "+" : "-"}$${formatMoney(Math.abs(amount))}`}
                      </p>
                      {isGlobal ? (
                        <p className="text-[10px] tabular-nums text-slate-400">≈ {formatUsd(Math.abs(amount))} USD</p>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-slate-500">
                        Balance:{" "}
                        <span className="font-semibold text-slate-800">
                          {isGlobal
                            ? `${formatAmount(usdToUsdt(log.balanceAfter, usdtRate))} USDT`
                            : `$${formatMoney(log.balanceAfter)}`}
                        </span>
                      </p>
                      {isGlobal ? (
                        <p className="text-[10px] tabular-nums text-slate-400">≈ {formatUsd(log.balanceAfter)} USD</p>
                      ) : null}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                    <p className="text-slate-600">{log.description || "—"}</p>
                    <p className="mt-1 text-slate-400">Reference: <span className="font-medium text-slate-600">{log.referenceId || "—"}</span></p>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Tablet & Desktop Table View (md+) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-6 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">Date</th>
                <th className="px-6 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">Description</th>
                <th className="px-6 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">Type</th>
                <th className="px-6 py-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-600">Amount</th>
                <th className="px-6 py-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-600">Balance After</th>
                <th className="px-6 py-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-600">Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingLogs ? (
                Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center">
                    <p className="text-sm font-semibold text-slate-700">{emptyTitle}</p>
                    <p className="mt-1 text-xs text-slate-500">{emptyText}</p>
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const amount = Number(log.amount || 0);
                  const isPositive = amount >= 0;
                  return (
                    <tr key={log._id} className="transition hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-6 py-3.5 text-xs text-slate-500 sm:text-sm">{formatDateTime(log.createdAt)}</td>
                      <td className="max-w-[280px] px-6 py-3.5 text-slate-700">
                        <span className="block truncate" title={log.description || ""}>{log.description || "—"}</span>
                      </td>
                      <td className="px-6 py-3.5">
                        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}>{badgeLabel}</span>
                      </td>
                      <td className={`whitespace-nowrap px-6 py-3.5 text-right font-bold tabular-nums ${isPositive ? "text-emerald-600" : "text-red-600"}`}>
                        <span className="block">
                          {isGlobal
                            ? `${isPositive ? "+" : "-"}${formatAmount(usdToUsdt(Math.abs(amount), usdtRate))} USDT`
                            : `${isPositive ? "+" : "-"}$${formatMoney(Math.abs(amount))}`}
                        </span>
                        {isGlobal ? (
                          <span className="block text-[10px] font-normal text-slate-400">≈ {formatUsd(Math.abs(amount))} USD</span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-right font-medium text-slate-900">
                        <span className="block">
                          {isGlobal
                            ? `${formatAmount(usdToUsdt(log.balanceAfter, usdtRate))} USDT`
                            : `$${formatMoney(log.balanceAfter)}`}
                        </span>
                        {isGlobal ? (
                          <span className="block text-[10px] font-normal text-slate-400">≈ {formatUsd(log.balanceAfter)} USD</span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-xs text-slate-500 sm:text-sm">{log.referenceId || "—"}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!loadingLogs && total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:gap-4 sm:px-6 sm:py-4">
            <p className="text-xs tabular-nums text-slate-500 sm:text-sm">Page {safePage} of {Math.max(totalPages, 1)}</p>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                  aria-label={`Previous page of ${title?.toLowerCase()}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ChevronLeft size={14} />
                  <span className="hidden sm:inline">Previous</span>
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage >= totalPages}
                  aria-label={`Next page of ${title?.toLowerCase()}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span className="hidden sm:inline">Next</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
