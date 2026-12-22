"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { formatDateTime } from "@/lib/dateFormat";
import { useUserCurrency } from "../components/UserCurrencyProvider";
import { formatAmount, formatUsd, usdToUsdt } from "@/lib/currency";

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      <td className="px-4 py-3 sm:px-6 sm:py-3.5"><div className="h-3 w-28 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5"><div className="h-5 w-16 bg-slate-200 rounded-full" /></td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5 text-right"><div className="h-4 w-16 bg-slate-200 rounded ml-auto" /></td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5 text-right"><div className="h-4 w-16 bg-slate-200 rounded ml-auto" /></td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5 hidden md:table-cell"><div className="h-3 w-40 bg-slate-200 rounded" /></td>
    </tr>
  );
}

function SkeletonCard() {
  return (
    <article className="animate-pulse p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="h-3 w-32 bg-slate-200 rounded" />
          <div className="mt-1 h-3 w-16 bg-slate-200 rounded" />
        </div>
        <div className="flex shrink-0 items-end gap-2">
          <div className="h-5 w-16 bg-slate-200 rounded-full" />
          <div className="h-4 w-16 bg-slate-200 rounded ml-auto" />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
        <div>
          <div className="h-3 w-24 bg-slate-200 rounded" />
        </div>
        <div>
          <div className="h-3 w-24 bg-slate-200 rounded" />
        </div>
        <div className="text-right">
          <div className="h-3 w-20 bg-slate-200 rounded" />
        </div>
      </div>
    </article>
  );
}

const formatMoney = (val) => {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return '0.00';
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

function displayAmountProps(log, isGlobal, usdtRate) {
  const rawAmount = Number(log.amount || 0);
  const isPositive = rawAmount >= 0;
  const absAmount = Math.abs(rawAmount);
  const balanceAfter = Number(log.balanceAfter || 0);
  return {
    isPositive,
    amountMain: isGlobal
      ? `${isPositive ? "+" : "-"}${formatAmount(usdToUsdt(absAmount, usdtRate))} USDT`
      : `${isPositive ? "+" : ""}$${formatMoney(rawAmount)}`,
    amountUsdHint: isGlobal ? `≈ ${formatUsd(absAmount)} USD` : "",
    balanceMain: isGlobal
      ? `${formatAmount(usdToUsdt(balanceAfter, usdtRate))} USDT`
      : `$${formatMoney(balanceAfter)}`,
    balanceUsdHint: isGlobal ? `≈ ${formatUsd(balanceAfter)} USD` : "",
  };
}

const LogRow = memo(function LogRow({ log, isGlobal, usdtRate }) {
  const view = displayAmountProps(log, isGlobal, usdtRate);
  return (
    <tr key={log._id} className="hover:bg-slate-50/50 transition">
      <td className="px-4 py-3 sm:px-6 sm:py-3.5 text-xs text-slate-500 whitespace-nowrap sm:text-sm">{formatDateTime(log.createdAt)}</td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5">
        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${log.type === 'deposit' ? 'bg-emerald-50 text-emerald-700' : log.type === 'withdrawal' ? 'bg-red-50 text-red-700' : log.type === 'payment' ? 'bg-blue-50 text-blue-700' : 'bg-slate-50 text-slate-600'}`}>{log.type}</span>
      </td>
      <td className={`px-4 py-3 sm:px-6 sm:py-3.5 text-right font-bold whitespace-nowrap sm:text-sm ${view.isPositive ? 'text-emerald-600' : 'text-red-600'}`}>
        <span className="block">{view.amountMain}</span>
        {view.amountUsdHint ? <span className="block text-[10px] font-normal text-slate-400 tabular-nums">{view.amountUsdHint}</span> : null}
      </td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5 text-right text-slate-900 font-medium whitespace-nowrap sm:text-sm">
        <span className="block">{view.balanceMain}</span>
        {view.balanceUsdHint ? <span className="block text-[10px] font-normal text-slate-400 tabular-nums">{view.balanceUsdHint}</span> : null}
      </td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5 text-xs text-slate-500 hidden md:table-cell max-w-[250px] truncate sm:text-sm">{log.description || '-'}</td>
    </tr>
  );
});

function LogCard({ log, isGlobal, usdtRate }) {
  const view = displayAmountProps(log, isGlobal, usdtRate);
  const badgeClass = log.type === 'deposit' ? 'bg-emerald-50 text-emerald-700' : log.type === 'withdrawal' ? 'bg-red-50 text-red-700' : log.type === 'payment' ? 'bg-blue-50 text-blue-700' : 'bg-slate-50 text-slate-600';
  return (
    <article className="p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-slate-500 whitespace-nowrap sm:text-sm">{formatDateTime(log.createdAt)}</p>
        </div>
        <div className="flex shrink-0 items-end gap-2">
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${badgeClass}`}>{log.type}</span>
          <span className="text-right">
            <span className={`block font-bold tabular-nums text-[13px] sm:text-base ${view.isPositive ? 'text-emerald-600' : 'text-red-600'}`}>{view.amountMain}</span>
            {view.amountUsdHint ? <span className="block text-[10px] text-slate-400 tabular-nums">{view.amountUsdHint}</span> : null}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
        <div>
          <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Balance After</span>
          <span className="block font-semibold text-slate-900 tabular-nums">{view.balanceMain}</span>
          {view.balanceUsdHint ? <span className="block text-[10px] text-slate-400 tabular-nums">{view.balanceUsdHint}</span> : null}
        </div>
        <div>
          <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Type</span>
          <span className="font-medium text-slate-700 capitalize">{log.type}</span>
        </div>
        <div className="text-right">
          <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Reference</span>
          <span className="font-medium text-slate-700 truncate max-w-[90px]">{log.description || '—'}</span>
        </div>
      </div>
    </article>
  );
}

export default function BalanceHistoryPage() {
  const { user, loading: authLoading } = useAuth();
  const { dashboard, isLoading: currencyLoading, isGlobal, usdtRate, conversionLabel } = useUserCurrency();
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLogs, setTotalLogs] = useState(0);
  const [typeFilter, setTypeFilter] = useState("");

  const loadLogs = useCallback(async () => {
    if (!user?.uid) return;
    setIsLoading(true);
    try {
      setError("");
      const params = new URLSearchParams({ uid: user.uid, page: String(page), limit: "20" });
      if (typeFilter) params.set("type", typeFilter);
      const res = await fetch(`/api/user/balance-logs?${params}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load balance logs.");
      setLogs(data.logs || []);
      setTotalPages(data.totalPages || 1);
      setTotalLogs(data.total || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [user?.uid, page, typeFilter]);

  useEffect(() => { loadLogs(); }, [loadLogs]);

  const currencyPending = currencyLoading && !dashboard;
  if (authLoading || currencyPending) return <div className="max-w-7xl mx-auto px-4 py-10 text-slate-600 font-medium">Loading...</div>;

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 sm:text-sm">Wallet</p>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl mt-0.5">Wallet Balance History</h1>
          <p className="text-xs text-slate-600 mt-1 sm:text-sm">Complete transaction history ({totalLogs} entries).</p>
          {isGlobal && (
            <p className="mt-1.5 inline-flex flex-wrap items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              USDT Account · {conversionLabel}
            </p>
          )}
        </div>
        <div className="min-w-[150px] w-full sm:w-auto">
          <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(1); }}
            className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-orange-500/30 bg-white">
            <option value="">All Types</option>
            <option value="deposit">Deposit</option>
            <option value="payment">Payment</option>
            <option value="refund">Refund</option>
            <option value="admin">Admin Adjustment</option>
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm">
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button type="button" onClick={loadLogs}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
            Retry
          </button>
        </div>
      )}

      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Mobile Compact Card View (< md) */}
        <div className="md:hidden divide-y divide-slate-100">
          {isLoading ? (
            Array.from({ length: 5 }).map((_, i) => <SkeletonCard key={i} />)
          ) : logs.length === 0 ? (
            <div className="px-4 py-10 sm:px-6 sm:py-12 text-center text-slate-500">No balance logs found.</div>
          ) : (
            logs.map((log) => <LogCard key={log._id} log={log} isGlobal={isGlobal} usdtRate={usdtRate} />)
          )}
        </div>

        {/* Tablet & Desktop Table View (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-xs sm:text-sm text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-4 py-3 sm:px-6 sm:py-3.5 font-semibold text-slate-600 uppercase text-[11px] tracking-wider sm:text-[12px]">Date</th>
                <th className="px-4 py-3 sm:px-6 sm:py-3.5 font-semibold text-slate-600 uppercase text-[11px] tracking-wider sm:text-[12px]">Type</th>
                <th className="px-4 py-3 sm:px-6 sm:py-3.5 font-semibold text-slate-600 uppercase text-[11px] tracking-wider text-right sm:text-[12px]">Amount</th>
                <th className="px-4 py-3 sm:px-6 sm:py-3.5 font-semibold text-slate-600 uppercase text-[11px] tracking-wider text-right sm:text-[12px]">Balance After</th>
                <th className="px-4 py-3 sm:px-6 sm:py-3.5 font-semibold text-slate-600 uppercase text-[11px] tracking-wider hidden md:table-cell sm:text-[12px]">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
              ) : logs.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 sm:px-6 sm:py-10 text-center text-slate-500">No balance logs found.</td></tr>
              ) : logs.map((log) => (
                <LogRow key={log._id} log={log} isGlobal={isGlobal} usdtRate={usdtRate} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {!isLoading && totalPages > 1 && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-6 sm:py-4 rounded-b-xl flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <p className="text-xs text-slate-500 tabular-nums sm:text-sm">Page {page} of {totalPages}</p>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
              aria-label="Previous page of balance logs"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed">
              <ChevronLeft size={14} />
              <span className="hidden sm:inline">Previous</span>
            </button>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
              aria-label="Next page of balance logs"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed">
              <span className="hidden sm:inline">Next</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
