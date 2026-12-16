"use client";

import { useEffect, useRef, useState } from "react";
import { useAdmin } from "../components/AdminProvider";
import { useDepositAlerts } from "../components/DepositAlertProvider";
import { hasPermission } from "@/lib/permissions";
import Swal from "sweetalert2";
import Pagination from "@/app/Component/Pagination";
import { formatDate } from "@/lib/dateFormat";

const ITEMS_PER_PAGE = 20;

export default function AdminDepositsPage() {
  const { profile } = useAdmin();
  const role = profile?.role || "customer";
  const canApprove = hasPermission(role, "approve_deposits");
  const canReject = hasPermission(role, "reject_deposits");

  const [deposits, setDeposits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [previewImg, setPreviewImg] = useState(null);
  const [processingId, setProcessingId] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [highlightId, setHighlightId] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const { lastEventSeq } = useDepositAlerts();

  // Request deduplication: prevents duplicate in-flight fetches when
  // multiple effects trigger simultaneously (e.g., filter change + SSE event).
  const inflightRef = useRef(null);
  const requestSeqRef = useRef(0);

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return "0.00";
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 });
  };

  const statusColors = {
    pending: "bg-amber-50 text-amber-700",
    approved: "bg-emerald-50 text-emerald-700",
    rejected: "bg-red-50 text-red-700",
  };

  const statusBadge = (status) => (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${statusColors[status] || "bg-slate-50 text-slate-600"}`}>
      {status}
    </span>
  );

  const loadDeposits = async (targetPage = page) => {
    // Deduplicate concurrent requests for the same page+filter combo
    const key = `${filter}:${targetPage}`;
    if (inflightRef.current?.key === key) {
      return inflightRef.current.promise;
    }
    const requestSeq = ++requestSeqRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      // "all" sends no status: every record, latest first.
      if (filter && filter !== "all") params.set("status", filter);
      params.set("page", String(targetPage));
      params.set("limit", String(ITEMS_PER_PAGE));
      const promise = fetch(`/api/admin/deposits?${params}`).then((res) => res.json());
      inflightRef.current = { key, promise };
      const data = await promise;
      if (data.success && requestSeqRef.current === requestSeq) {
        const list = data.deposits || [];
        setDeposits(list);
        setTotalPages(
          typeof data.totalPages === "number"
            ? data.totalPages
            : Math.ceil(list.length / ITEMS_PER_PAGE)
        );
        // Deep-link from a deposit notification: show all records (latest
        // first) and highlight the referenced one.
        try {
          const deep = window.sessionStorage.getItem("ab_open_deposit");
          if (deep) {
            window.sessionStorage.removeItem("ab_open_deposit");
            setHighlightId(deep);
            setPage(1);
            if (filter !== "all") setFilter("all");
          }
        } catch { /* highlight is best-effort */ }
      }
    } catch (err) {
      console.error(err);
    } finally {
      if (inflightRef.current?.key === key) {
        inflightRef.current = null;
      }
      if (requestSeqRef.current === requestSeq) setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      loadDeposits(1);
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);
  // Live update: a new deposit or an approve/reject made anywhere
  // (user app, another staff member) refreshes the current page.
  useEffect(() => {
    if (lastEventSeq === 0) return undefined;
    const timer = window.setTimeout(() => loadDeposits(page), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastEventSeq]);

  const totalPagesSafe = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), totalPagesSafe);
  const paginatedDeposits = deposits;

  const goToPage = (p) => {
    const next = Math.min(Math.max(1, p), totalPagesSafe);
    setPage(next);
    loadDeposits(next);
  };

  const openDepositFile = async (deposit, field, label) => {
    setPreviewLoading(true);
    setPreviewImg({ src: null, label });
    try {
      const res = await fetch(`/api/admin/deposits?id=${encodeURIComponent(deposit._id)}`);
      const data = await res.json();
      if (!res.ok || !data.success || !data.deposit?.[field]) {
        throw new Error("The file is no longer available.");
      }
      setPreviewImg({ src: data.deposit[field], label });
    } catch (error) {
      setPreviewImg(null);
      await Swal.fire({ icon: "error", title: "Unable to load file", text: error.message });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleApprove = async (depositId) => {
    const confirmed = await Swal.fire({
      icon: "question", title: "Approve Deposit?", text: "User balance will be updated immediately.",
      showCancelButton: true, confirmButtonText: "Yes, approve",
    });
    if (!confirmed.isConfirmed) return;

    setProcessingId(depositId);
    try {
      const res = await fetch("/api/admin/deposits", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          depositId,
          status: "approved",
          approverUid: profile?.uid || "",
          approverRole: profile?.role,
          approverEmail: profile?.email,
        }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        await Swal.fire({ icon: "error", title: "Failed", text: result.message });
        return;
      }
      await Swal.fire({ icon: "success", title: "Approved", timer: 1200, showConfirmButton: false });
      // Optimistic row patch: update the row in-place instead of refetching
      // the entire page. The server returns the updated deposit.
      if (result.deposit) {
        setDeposits((prev) =>
          prev.map((d) => (String(d._id) === String(depositId) ? { ...result.deposit, status: "approved" } : d))
        );
      }
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (depositId) => {
    const { value: result } = await Swal.fire({
      icon: "warning",
      title: "Reject Deposit",
      html: `
        <label style="display:block;text-align:left;font-size:13px;font-weight:500;color:#334155;margin-bottom:6px;">Reason for rejection *</label>
        <input id="swal-reject-reason" class="swal2-input" placeholder="Enter reason..." style="margin:0 0 12px;width:100%;" />
        <label style="display:block;text-align:left;font-size:13px;font-weight:500;color:#334155;margin-bottom:6px;">Supporting file (optional)</label>
        <input id="swal-reject-file" type="file" accept="image/*" class="swal2-file" style="margin:0;width:100%;" />
      `,
      showCancelButton: true,
      confirmButtonText: "Reject",
      focusConfirm: false,
      preConfirm: () => {
        const reason = document.getElementById("swal-reject-reason")?.value?.trim();
        if (!reason) {
          Swal.showValidationMessage("Please enter a reason for rejection.");
          return false;
        }
        const fileInput = document.getElementById("swal-reject-file");
        const file = fileInput?.files?.[0];
        if (!file) return { reason, rejectionFile: null };
        if (!file.type.startsWith("image/")) {
          Swal.showValidationMessage("Supporting file must be an image.");
          return false;
        }
        if (file.size > 5 * 1024 * 1024) {
          Swal.showValidationMessage("Supporting file must be under 5MB.");
          return false;
        }
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve({ reason, rejectionFile: reader.result });
          reader.onerror = () => reject(new Error("Failed to read file."));
          reader.readAsDataURL(file);
        });
      },
    });
    if (!result?.reason) return;
    setProcessingId(depositId);
    try {
      const res = await fetch("/api/admin/deposits", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ depositId, status: "rejected", rejectionReason: result.reason, rejectionFile: result.rejectionFile || null }),
      });
      const rejectData = await res.json();
      if (!res.ok || !rejectData.success) {
        await Swal.fire({ icon: "error", title: "Failed", text: rejectData.message });
        return;
      }
      await Swal.fire({ icon: "success", title: "Rejected", timer: 1200, showConfirmButton: false });
      // Optimistic row patch: update the row in-place instead of refetching
      if (rejectData.deposit) {
        setDeposits((prev) =>
          prev.map((d) => (String(d._id) === String(depositId) ? { ...rejectData.deposit, status: "rejected" } : d))
        );
      }
    } finally {
      setProcessingId(null);
    }
  };

  const actionButtons = (dep) => {
    if (dep.status !== "pending") return <span className="text-slate-300 text-xs">—</span>;
    return (
      <div className="flex gap-1.5 justify-center">
        {canApprove && (
          <button
            onClick={() => handleApprove(dep._id)}
            disabled={processingId === dep._id}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs text-white font-medium transition hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {processingId === dep._id ? (
              <><span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Processing</>
            ) : "Approve"}
          </button>
        )}
        {canReject && (
          <button
            onClick={() => handleReject(dep._id)}
            disabled={processingId === dep._id}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs text-white font-medium transition hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {processingId === dep._id ? (
              <><span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Processing</>
            ) : "Reject"}
          </button>
        )}
        {!canApprove && !canReject && (
          <span className="text-xs text-slate-400">View only</span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="mb-1 text-xl font-semibold sm:text-2xl text-slate-900">Deposit Verification</h1>
          <p className="text-sm text-slate-500">Review and approve/reject deposit requests</p>
        </div>
      </header>

      <div className="flex flex-wrap gap-2 sm:flex-nowrap sm:justify-center">
        {[
          { key: "all", label: "All" },
          { key: "approved", label: "Approved" },
          { key: "pending", label: "Pending" },
          { key: "rejected", label: "Rejected" },
        ].map(({ key, label }) => (
          <button
            key={key}
            onClick={() => { setFilter(key); setHighlightId(null); }}
            className={`flex-1 sm:flex-initial text-center sm:text-left rounded-lg font-medium capitalize transition-colors text-sm px-3 sm:px-4 py-2 ${filter === key ? "bg-[#F59E0B] text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500" role="status">
          <svg className="animate-spin h-5 w-5 text-slate-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          Loading…
        </div>
      ) : deposits.length ? (
        <>
          <section aria-label="Deposits" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 bg-slate-50/70 px-5 sm:px-6 py-4 sm:py-5">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-semibold text-slate-900">Deposit requests</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {deposits.length} deposit{deposits.length === 1 ? "" : "s"} on this page
                </p>
              </div>
            </div>

            {/* Mobile: responsive cards (< md) — every deposit field is visible without a table scroll. */}
            <div className="md:hidden divide-y divide-slate-100">
              {deposits.map((dep) => {
                const user = dep.email || dep.uid;
                const colorClass = statusColors[dep.status] || "bg-slate-50 text-slate-600";
                return (
                  <article key={dep._id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-[13px] font-semibold text-slate-900" title={user}>
                            {user}
                          </p>
                          <span className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${colorClass} capitalize`}>
                            {dep.status}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">{formatDate(dep.createdAt)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">{actionButtons(dep)}</div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Account</span>
                        <span className="text-slate-700">{dep.account || "—"}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Amount (BDT)</span>
                        <span className="font-semibold text-slate-900 tabular-nums break-words">
                          {dep.amountBDT ? `${formatMoney(dep.amountBDT)}` : "—"}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Credited (USD)</span>
                        <span className="font-medium text-slate-700 tabular-nums break-words">
                          ${formatMoney(dep.creditedUSD || dep.amount)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Trx Ref</span>
                        <span className="font-mono text-slate-700 break-words">{dep.transactionRef || "—"}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Reference ID</span>
                        <span className="font-mono text-slate-700 break-words">{dep.referenceId || "—"}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 shrink-0">Payment screenshot</span>
                      {dep.screenshotAvailable ? (
                        <button
                          onClick={() => openDepositFile(dep, "screenshot", "Payment Screenshot")}
                          className="shrink-0 inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                        >
                          View
                        </button>
                      ) : (
                        <span className="text-slate-300 text-[11px]">—</span>
                      )}
                    </div>

                    {dep.status === "rejected" && (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[11px] text-slate-500 shrink-0">Reason</span>
                        </div>
                        <p className="mt-0.5 text-[12px] text-slate-700 break-words">
                          {dep.rejectionReason || "—"}
                        </p>
                        {dep.rejectionFileAvailable && (
                          <button
                            onClick={() => openDepositFile(dep, "rejectionFile", "Rejection Supporting File")}
                            className="mt-1 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          >
                            View supporting file
                          </button>
                        )}
                      </>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Tablet & Desktop: semantic table inside a horizontal-scroll wrapper (md+). */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-xs sm:text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/70">
                  <tr>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">Date</th>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">User</th>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">Account</th>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-right text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">Amount (BDT)</th>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-right text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">Credited (USD)</th>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">Trx Ref</th>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">Reference ID</th>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-center text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">SS</th>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-center text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">Status</th>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">Reason</th>
                    <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-center text-[11px] sm:text-xs font-semibold text-slate-700 whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deposits.map((dep) => (
                    <tr key={dep._id} className={`transition-colors hover:bg-slate-50/60 ${highlightId && String(dep._id) === String(highlightId) ? "bg-amber-50/70 ring-1 ring-inset ring-amber-400/60" : ""}`}>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-slate-600 whitespace-nowrap">{formatDate(dep.createdAt)}</td>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-slate-800 font-medium whitespace-nowrap">{dep.email || dep.uid}</td>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-slate-600 whitespace-nowrap">{dep.account || "—"}</td>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-slate-800 text-right whitespace-nowrap tabular-nums">
                        {dep.amountBDT ? `${formatMoney(dep.amountBDT)}` : "—"}
                      </td>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-slate-800 text-right whitespace-nowrap tabular-nums">
                        ${formatMoney(dep.creditedUSD || dep.amount)}
                      </td>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-slate-600 whitespace-nowrap font-mono text-[11px]">{dep.transactionRef || "—"}</td>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-slate-600 whitespace-nowrap font-mono text-[11px]">{dep.referenceId || "—"}</td>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-center whitespace-nowrap">
                        {dep.screenshotAvailable ? (
                          <button onClick={() => openDepositFile(dep, "screenshot", "Payment Screenshot")} className="inline-block rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">
                            View
                          </button>
                        ) : (
                          <span className="text-slate-300 text-xs">—</span>
                        )}
                      </td>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-center whitespace-nowrap">{statusBadge(dep.status)}</td>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-slate-500 text-[11px] max-w-[160px]">
                        {dep.status === "rejected" ? (
                          <div className="space-y-1">
                            <p className="break-words">{dep.rejectionReason || "—"}</p>
                            {dep.rejectionFileAvailable && (
                              <button
                                onClick={() => openDepositFile(dep, "rejectionFile", "Rejection Supporting File")}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              >
                                View file
                              </button>
                            )}
                          </div>
                        ) : "—"}
                      </td>
                      <td className="px-4 sm:px-5 py-3 sm:py-3.5 text-center whitespace-nowrap">
                        {dep.status === "pending" ? (
                          <div className="flex gap-1.5 justify-center">{actionButtons(dep)}</div>
                        ) : (
                          <span className="text-slate-300 text-xs">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <Pagination page={safePage} totalPages={totalPagesSafe} onPageChange={goToPage} />
        </>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">
          {filter === "all" ? "No deposits found." : `No ${filter} deposits found.`}
        </div>
      )}

      {previewImg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setPreviewImg(null)}>
          <div className="relative max-w-3xl mx-4" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setPreviewImg(null)} className="absolute -right-3 -top-3 bg-white rounded-full w-8 h-8 flex items-center justify-center shadow-lg text-slate-700 hover:text-slate-900">&times;</button>
            {previewImg.label && (
              <p className="mb-2 text-center text-sm font-medium text-white">{previewImg.label}</p>
            )}
            {previewLoading ? (
              <p className="rounded-lg bg-white px-6 py-8 text-sm text-slate-700">Loading file...</p>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewImg.src} alt={previewImg.label || "Payment proof"} className="max-h-[85vh] w-auto rounded-lg" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
