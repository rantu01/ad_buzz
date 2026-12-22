"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Receipt, X } from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useUserAlerts } from "../components/UserAlertProvider";
import { useUserCurrency } from "../components/UserCurrencyProvider";
import { formatDate } from "@/lib/dateFormat";
import { formatAmount, formatUsd, getDepositDisplayAmounts } from "@/lib/currency";

const ITEMS_PER_PAGE = 20;

function formatMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function paymentMethodLabel(dep) {
  return (dep.paymentMethod || "").replace(/_/g, " ") || "—";
}

function statusBadge(status) {
  const colors = {
    pending: "bg-amber-50 text-amber-700",
    approved: "bg-emerald-50 text-emerald-700",
    rejected: "bg-red-50 text-red-700",
  };
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium capitalize sm:px-2.5 sm:text-xs ${colors[status] || "bg-slate-50 text-slate-600"}`}>
      {status || "—"}
    </span>
  );
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      <td className="px-3 py-3 md:px-4"><div className="h-3 w-20 bg-slate-200 rounded" /></td>
      <td className="px-3 py-3 md:px-4"><div className="h-3 w-24 bg-slate-200 rounded" /></td>
      <td className="px-3 py-3 text-right md:px-4"><div className="h-4 w-16 bg-slate-200 rounded ml-auto" /></td>
      <td className="px-3 py-3 text-right md:px-4"><div className="h-4 w-16 bg-slate-200 rounded ml-auto" /></td>
      <td className="px-3 py-3 md:px-4"><div className="h-3 w-24 bg-slate-200 rounded" /></td>
      <td className="px-3 py-3 md:px-4"><div className="h-3 w-20 bg-slate-200 rounded" /></td>
      <td className="px-3 py-3 text-center md:px-4"><div className="h-9 w-9 bg-slate-200 rounded-md mx-auto" /></td>
      <td className="px-3 py-3 text-center md:px-4"><div className="h-5 w-16 bg-slate-200 rounded-full mx-auto" /></td>
      <td className="px-3 py-3 md:px-4"><div className="h-3 w-24 bg-slate-200 rounded" /></td>
    </tr>
  );
}

function SkeletonCard() {
  return (
    <div className="animate-pulse space-y-2.5 p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="h-3 w-20 rounded bg-slate-200" />
        <div className="h-5 w-16 rounded-full bg-slate-200" />
      </div>
      <div className="h-3.5 w-2/3 rounded bg-slate-200" />
      <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 sm:grid-cols-3">
        <div className="h-3 w-16 rounded bg-slate-200" />
        <div className="h-3 w-14 rounded bg-slate-200" />
        <div className="h-3 w-12 rounded bg-slate-200" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="h-3 w-24 rounded bg-slate-200" />
        <div className="h-8 w-24 rounded-lg bg-slate-200" />
      </div>
    </div>
  );
}

export default function PaymentHistoryPage() {
  const { user, loading: authLoading } = useAuth();
  const { depositSeq } = useUserAlerts();
  const { dashboard, isLoading: currencyLoading, isGlobal, usdtRate, conversionLabel } = useUserCurrency();
  const currencyPending = currencyLoading && !dashboard;
  const [deposits, setDeposits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [previewImg, setPreviewImg] = useState(null);
  const previewTriggerRef = useRef(null);
  const closePreviewRef = useRef(null);

  const loadDeposits = useCallback(async () => {
    if (!user?.uid) return;
    try {
      setError("");
      const res = await fetch(`/api/user/deposit?uid=${encodeURIComponent(user.uid)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load payment history.");
      setDeposits(data.deposits || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [user?.uid]);

  useEffect(() => { loadDeposits(); }, [loadDeposits]);

  // Live update: an approval/rejection pushes a notify event and the list
  // refreshes so the new stage is visible immediately.
  useEffect(() => {
    if (depositSeq > 0) loadDeposits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depositSeq]);

  const openPreview = (src, label, event) => {
    previewTriggerRef.current = event?.currentTarget || document.activeElement;
    setPreviewImg({ src, label });
  };

  const closePreview = useCallback(() => {
    setPreviewImg(null);
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => previewTriggerRef.current?.focus?.());
    }
  }, []);

  useEffect(() => {
    if (!previewImg) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") closePreview();
    };
    document.addEventListener("keydown", onKeyDown);
    closePreviewRef.current?.focus();
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [previewImg, closePreview]);

  const totalPages = Math.ceil(deposits.length / ITEMS_PER_PAGE);
  const safePage = Math.min(Math.max(page, 1), Math.max(totalPages, 1));
  const paginatedDeposits = deposits.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);
  const shownStart = deposits.length === 0 ? 0 : (safePage - 1) * ITEMS_PER_PAGE + 1;
  const shownEnd = Math.min(safePage * ITEMS_PER_PAGE, deposits.length);

  const cellClass = "px-3 py-3 align-middle md:px-4 md:py-3.5";
  const headerClass = "px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap md:px-4";

  if (authLoading) {
    return <div className="py-10 text-slate-600 font-medium">Loading payment history...</div>;
  }

  if (loading || currencyPending) {
    return (
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <div className="animate-pulse">
          <div className="h-3 w-16 rounded bg-slate-200" />
          <div className="h-7 w-44 max-w-full rounded bg-slate-200 mt-2" />
          <div className="h-4 w-60 max-w-full rounded bg-slate-200 mt-2" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden sm:rounded-2xl">
          <div className="md:hidden divide-y divide-slate-100">
            {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1080px] border-collapse text-xs md:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60">
                  {["Date", "Account", "Amount (BDT)", "Credited (USD)", "Transaction Ref", "Payment Method", "Screenshot", "Status", "Rejection Reason"].map((h) => (
                    <th key={h} className={headerClass}>
                      <div className="h-3 w-16 rounded bg-slate-200" />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500 sm:text-sm">Payments</p>
        <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl lg:text-3xl">Payment History</h1>
        <p className="mt-1 text-xs text-slate-600 sm:text-sm">View all your deposit requests and their current status.</p>
        {isGlobal && (
          <p className="mt-1.5 inline-flex flex-wrap items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
            USDT Account · {conversionLabel}
          </p>
        )}
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm">
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button type="button" onClick={loadDeposits}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 active:bg-red-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
            Retry
          </button>
        </div>
      )}

      {deposits.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:rounded-2xl sm:p-10">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
            <Receipt size={20} aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-800">No payments yet.</p>
          <p className="mt-1 text-xs text-slate-500">Make your first deposit to see it here.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden sm:rounded-2xl">
          {/* Mobile compact card view (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {paginatedDeposits.map((dep) => {
              const amounts = getDepositDisplayAmounts(dep, usdtRate);
              return (
              <article key={dep._id} className="space-y-2.5 p-3.5 sm:p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Date</span>
                    <span className="block text-[13px] font-medium text-slate-800 tabular-nums">{formatDate(dep.createdAt) || "—"}</span>
                  </div>
                  <div className="shrink-0">{statusBadge(dep.status)}</div>
                </div>

                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Account</span>
                  <p className="truncate text-[13px] font-semibold text-slate-900" title={dep.account || ""}>{dep.account || "—"}</p>
                  {amounts.isGlobal && dep.network ? (
                    <span className="mt-0.5 block text-[10px] text-slate-500">Network: {dep.network}</span>
                  ) : null}
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px] sm:grid-cols-3">
                  <div className="min-w-0">
                    <span className="block text-[10px] uppercase tracking-wide text-slate-400">{amounts.isGlobal ? "Amount (USDT)" : "Amount (BDT)"}</span>
                    <span className="block font-semibold text-slate-900 tabular-nums break-words">
                      {amounts.isGlobal
                        ? `${formatAmount(amounts.amountUSDT)} USDT`
                        : dep.amountBDT ? formatMoney(dep.amountBDT) : "—"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] uppercase tracking-wide text-slate-400">Credited (USD)</span>
                    <span className="block font-semibold text-slate-900 tabular-nums break-words">
                      {amounts.isGlobal ? formatUsd(amounts.usdAmount) : `$${formatMoney(dep.creditedUSD || dep.amount)}`}
                    </span>
                    {amounts.isGlobal ? (
                      <span className="mt-0.5 block text-[10px] text-slate-400">USDT → USD equivalent</span>
                    ) : null}
                  </div>
                  <div className="col-span-2 min-w-0 sm:col-span-1 sm:text-right">
                    <span className="block text-[10px] uppercase tracking-wide text-slate-400">Method</span>
                    <span className="block font-medium capitalize text-slate-700 truncate" title={paymentMethodLabel(dep)}>{paymentMethodLabel(dep)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Transaction ref</span>
                    <span className="block font-mono text-[11px] text-slate-600 break-all">{dep.transactionRef || "—"}</span>
                  </div>
                  {dep.screenshot ? (
                    <button type="button" onClick={(e) => openPreview(dep.screenshot, "Payment Screenshot", e)}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={dep.screenshot} alt="" className="h-6 w-6 shrink-0 rounded border border-slate-200 object-cover" />
                      View screenshot
                    </button>
                  ) : (
                    <span className="shrink-0 text-[11px] text-slate-400">No screenshot</span>
                  )}
                </div>

                {dep.status === "rejected" && (
                  <div className="rounded-lg border border-red-100 bg-red-50/60 p-2.5">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-red-400">Rejection reason</span>
                    <p className="mt-0.5 break-words text-[11px] text-red-700">{dep.rejectionReason || "—"}</p>
                    {dep.rejectionFile && (
                      <button type="button" onClick={(e) => openPreview(dep.rejectionFile, "Rejection Supporting File", e)}
                        className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] font-medium text-red-700 transition hover:bg-red-100 active:bg-red-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={dep.rejectionFile} alt="" className="h-5 w-5 rounded border border-slate-200 object-cover" />
                        View supporting file
                      </button>
                    )}
                  </div>
                )}
              </article>
              );
            })}
          </div>

          {/* Tablet & desktop table view (md+) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1080px] border-collapse text-left text-xs md:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60">
                  <th className={headerClass}>Date</th>
                  <th className={headerClass}>Account</th>
                  <th className={`${headerClass} text-right`}>{isGlobal ? "Amount (USDT)" : "Amount (BDT)"}</th>
                  <th className={`${headerClass} text-right`}>Credited (USD)</th>
                  <th className={headerClass}>Transaction Ref</th>
                  <th className={headerClass}>Payment Method</th>
                  <th className={`${headerClass} text-center`}>Screenshot</th>
                  <th className={`${headerClass} text-center`}>Status</th>
                  <th className={headerClass}>Rejection Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedDeposits.map((dep) => {
                  const amounts = getDepositDisplayAmounts(dep, usdtRate);
                  return (
                  <tr key={dep._id} className="transition-colors hover:bg-slate-50/60">
                    <td className={`${cellClass} whitespace-nowrap text-slate-600 tabular-nums`}>{formatDate(dep.createdAt) || "—"}</td>
                    <td className={`${cellClass} min-w-[140px] font-medium text-slate-800`}>
                      <span className="block break-words">{dep.account || "—"}</span>
                      {amounts.isGlobal && dep.network ? (
                        <span className="mt-0.5 block text-[10px] font-normal text-slate-500">Network: {dep.network}</span>
                      ) : null}
                    </td>
                    <td className={`${cellClass} whitespace-nowrap text-right text-slate-800 tabular-nums`}>
                      {amounts.isGlobal
                        ? `${formatAmount(amounts.amountUSDT)} USDT`
                        : dep.amountBDT ? formatMoney(dep.amountBDT) : "—"}
                    </td>
                    <td className={`${cellClass} whitespace-nowrap text-right text-slate-800 tabular-nums`}>
                      {amounts.isGlobal ? formatUsd(amounts.usdAmount) : `$${formatMoney(dep.creditedUSD || dep.amount)}`}
                    </td>
                    <td className={`${cellClass} whitespace-nowrap font-mono text-[11px] text-slate-600`}>{dep.transactionRef || "—"}</td>
                    <td className={`${cellClass} whitespace-nowrap capitalize text-slate-600`}>{paymentMethodLabel(dep)}</td>
                    <td className={`${cellClass} text-center whitespace-nowrap`}>
                      {dep.screenshot ? (
                        <button type="button" onClick={(e) => openPreview(dep.screenshot, "Payment Screenshot", e)}
                          aria-label={`View payment screenshot for ${dep.account || "deposit"}`}
                          className="inline-block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={dep.screenshot} alt="" className="mx-auto h-10 w-10 rounded-md object-cover border border-slate-200 transition hover:ring-2 hover:ring-orange-400 active:ring-2 active:ring-orange-400" />
                        </button>
                      ) : (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </td>
                    <td className={`${cellClass} text-center whitespace-nowrap`}>{statusBadge(dep.status)}</td>
                    <td className={`${cellClass} text-xs text-slate-500`}>
                      {dep.status === "rejected" ? (
                        <div className="max-w-[180px] space-y-1">
                          <p className="break-words">{dep.rejectionReason || "—"}</p>
                          {dep.rejectionFile && (
                            <button type="button" onClick={(e) => openPreview(dep.rejectionFile, "Rejection Supporting File", e)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={dep.rejectionFile} alt="" className="h-5 w-5 rounded object-cover border border-slate-200" />
                              View file
                            </button>
                          )}
                        </div>
                      ) : "—"}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {deposits.length > 0 && totalPages > 1 && (
        <nav aria-label="Payment history pagination"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm sm:px-4 sm:py-3">
          <p className="text-xs text-slate-500 tabular-nums">
            Showing {shownStart}–{shownEnd} of {deposits.length} payments
          </p>
          <div className="flex items-center gap-1.5">
            <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page of payment history"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 disabled:cursor-not-allowed disabled:opacity-45">
              <ChevronLeft size={14} aria-hidden="true" />
              <span className="hidden sm:inline">Prev</span>
            </button>
            <span className="px-2 text-xs font-semibold text-slate-700 tabular-nums">Page {safePage} of {totalPages}</span>
            <button type="button" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page of payment history"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 active:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 disabled:cursor-not-allowed disabled:opacity-45">
              <span className="hidden sm:inline">Next</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </nav>
      )}

      {previewImg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4" onClick={closePreview}>
          <div role="dialog" aria-modal="true" aria-labelledby="payment-preview-title"
            className="relative flex max-h-full w-full max-w-3xl flex-col items-center pt-9"
            onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={closePreview} aria-label="Close preview" ref={closePreviewRef}
              className="absolute right-0 top-0 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-700 shadow-lg transition hover:text-slate-900 active:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 sm:h-11 sm:w-11">
              <X size={18} aria-hidden="true" />
            </button>
            <p id="payment-preview-title" className="mb-2 text-center text-sm font-medium text-white">{previewImg.label || "Preview"}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewImg.src} alt={previewImg.label || "Preview"}
              className="max-h-[80vh] w-auto max-w-full rounded-lg object-contain shadow-xl" />
          </div>
        </div>
      )}
    </div>
  );
}
