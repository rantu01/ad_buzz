"use client";

import { useState, useEffect, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { Calendar, Search, Loader2, Mail, Folder, Layout, Plus, Menu, X, Shield, LogOut, FileText, ArrowUpDown, Eye, EyeOff } from "lucide-react";
import Swal from "sweetalert2";
import { formatDate } from "@/lib/dateFormat";

const PAGE_SIZE = 20;

// Local formatMoney function (separate from any imports to avoid conflicts)
function formatMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function SkeletonCard() {
  return (
    <article className="p-4 rounded-xl bg-slate-50/50 shadow-sm sm:p-5 lg:p-6">
      <div className="h-6 w-28 rounded bg-slate-200" />
      <div className="h-4 w-16 rounded bg-slate-200" />
      <div className="h-3 w-16 rounded bg-slate-200" />
    </article>
  );
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      <td className="px-4 py-3 sm:px-6 sm:py-3.5"><div className="h-3 w-24 rounded bg-slate-200" /></td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5"><div className="h-3 w-32 rounded bg-slate-200" /></td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5"><div className="h-3 w-16 rounded bg-slate-200" /></td>
      <td className="px-4 py-3 text-right sm:px-6 sm:py-3.5"><div className="ml-auto h-4 w-16 rounded bg-slate-200" /></td>
      <td className="px-4 py-3 text-right sm:px-6 sm:py-3.5"><div className="ml-auto h-4 w-16 rounded bg-slate-200" /></td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5"><div className="h-3 w-24 rounded bg-slate-200" /></td>
      <td className="px-4 py-3 sm:px-6 sm:py-3.5"><div className="h-3 w-16 rounded bg-slate-200" /></td>
    </tr>
  );
}

function StatusBadge({ status }) {
  const statusMap = {
    pending: { bg: "bg-orange-100", text: "orange-600", label: "Pending" },
    in_review: { bg: "bg-orange-100", text: "orange-600", label: "In Review" },
    approved: { bg: "bg-emerald-100", text: "emerald-600", label: "Refunded" },
    rejected: { bg: "bg-red-100", text: "red-600", label: "Rejected" },
    completed: { bg: "bg-emerald-100", text: "emerald-600", label: "Completed" },
    processing: { bg: "bg-orange-100", text: "orange-600", label: "Processing" },
  };

  const s = statusMap[status] || { bg: "bg-slate-100", text: "slate-600", label: status || "Unknown" };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.bg} text-${s.text}`}>
      {s.label}
    </span>
  );
}

export default function RefundsPage() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const uid = user?.uid;

  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState("wallet_balance"); // "wallet_balance" | "one_deposit"
  const [form, setForm] = useState({
    amount: "",
    reason: "refund_dropdown_1",
    sendToBank: null,
    accountHolderName: "",
    accountNumber: "",
    branchName: "",
    note: "",
    selectedDeposit: null,
    type: "wallet_balance", // "wallet_balance" | "one_deposit"
  });
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [reviewStep, setReviewStep] = useState(false);
  const [selectedRefund, setSelectedRefund] = useState(null);

  const [toolbarState, setToolbarState] = useState({
    filterTab: "all",
    search: "",
    dateFrom: "",
    dateTo: "",
  });

  // Load user dashboard data
  const dashboardQuery = useQuery({
    queryKey: ["user", "dashboard", uid],
    queryFn: async () => {
      if (!uid) return null;
      const res = await fetch(`/api/user/dashboard?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (!data.success) throw new Error("Failed to load dashboard");
      return data.dashboard;
    },
    enabled: Boolean(uid),
  });

  // Load bank accounts for refund modal
  const bankAccountsQuery = useQuery({
    queryKey: ["user", "bank-accounts", uid],
    queryFn: async () => {
      if (!uid) return [];
      const res = await fetch(`/api/user/bank-accounts?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (data.success) return data.accounts || [];
      return [];
    },
    enabled: Boolean(uid),
  });

  // Load user's deposits for one deposit refund tab
  const depositsQuery = useQuery({
    queryKey: ["user", "deposits", uid],
    queryFn: async () => {
      if (!uid) return [];
      const res = await fetch(`/api/user/deposit?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (data.success) return data.deposits || [];
      return [];
    },
    enabled: Boolean(uid),
  });

  // Load refund summary
  const summaryQuery = useQuery({
    queryKey: ["user", "refunds-summary", uid],
    queryFn: async () => {
      if (!uid) return null;
      const res = await fetch(`/api/user/refunds/summary?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load refund summary");
      return data;
    },
    enabled: Boolean(uid),
  });

  // Load refund history from the refunds collection
  const refundsQuery = useQuery({
    queryKey: ["user", "refunds-list", uid, page, toolbarState.filterTab, toolbarState.search],
    queryFn: async () => {
      if (!uid) return { logs: [], total: 0, page, totalPages: 1 };
      const params = new URLSearchParams({
        uid,
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (toolbarState.filterTab && toolbarState.filterTab !== "all") {
        params.set("status", toolbarState.filterTab);
      }
      if (toolbarState.search) {
        params.set("search", toolbarState.search);
      }
      const res = await fetch(`/api/user/refunds?${params}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load refunds");
      return data;
    },
    enabled: Boolean(uid),
    refetchInterval: false,
  });

  useEffect(() => {
    // Sync summary and refunds on mount
  }, [summaryQuery.data, refundsQuery.data]);

  const dashboard = dashboardQuery.data;
  const availableBalance = dashboard ? dashboard.availableBalance : 0;
  const isLoading = dashboardQuery.isLoading || summaryQuery.isLoading || refundsQuery.isLoading;

  // Summary data from API
  const summary = summaryQuery.data || {};
  const pending = summary.pending || 0;
  const approved = summary.approved || 0;
  const rejected = summary.rejected || 0;
  const totalRefunds = summary.totalRefunds || 0;
  const availableToRefund = summary.availableBalance || availableBalance;
  const totalPendingAmount = summary.totalPendingAmount || 0;
  const totalSentToBank = summary.totalSentToBank || 0;
  const totalBackToWallet = summary.totalBackToWallet || 0;

  const fmt = (v) => `$${formatMoney(v)}`;

  // Open modal
  const openModal = (type) => {
    setModalType(type);
    setModalOpen(true);
    let initialReason = "";
    if (type === "wallet_balance") {
      initialReason = "refund_dropdown_1";
    } else if (type === "one_deposit") {
      initialReason = "Refund for deposit";
    }
    setForm({
      amount: "",
      reason: initialReason,
      sendToBank: null,
      accountHolderName: "",
      accountNumber: "",
      branchName: "",
      note: "",
      selectedDeposit: null,
      type: type,
    });
    setFormError("");
    setReviewStep(false);
    setSelectedRefund(null);
  };

  // Close modal
  const closeModal = () => {
    setModalOpen(false);
  };

  // Handle form input changes
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  // Set reason from dropdown
  const setReason = (reason) => {
    setForm((prev) => ({ ...prev, reason }));
  };

  // Validate form
  const validateForm = () => {
    let errors = [];

    if (!form.amount || Number(form.amount) <= 0) {
      errors.push("Amount is required and must be greater than 0");
    }

    if (form.type === "wallet_balance") {
      if (!form.sendToBank) {
        errors.push("Please select a bank account");
      }
      if (!form.accountHolderName) {
        errors.push("Account holder name is required");
      }
      if (!form.accountNumber) {
        errors.push("Account number is required");
      }
    }

    if (form.reason?.trim().length === 0) {
      errors.push("Reason is required");
    }

    setFormError(errors.join(". "));
    return errors.length === 0;
  };

  // Submit refund request
  const submitRefundRequest = async () => {
    setFormSubmitting(true);
    setFormError("");

    try {
      const amount = Number(form.amount);
      if (!amount || amount <= 0) {
        setFormError("Amount is required and must be greater than 0");
        setFormSubmitting(false);
        return;
      }

      // For wallet_balance type, validate against available balance
      if (form.type === "wallet_balance") {
        if (!form.sendToBank) {
          setFormError("Please select a bank account");
          setFormSubmitting(false);
          return;
        }
        if (!form.accountHolderName) {
          setFormError("Account holder name is required");
          setFormSubmitting(false);
          return;
        }
        if (!form.accountNumber) {
          setFormError("Account number is required");
          setFormSubmitting(false);
          return;
        }
        if (amount > availableToRefund) {
          setFormError(`Refund amount exceeds available balance of ${fmt(availableToRefund)}`);
          setFormSubmitting(false);
          return;
        }
      }

      // For one_deposit type, validate deposit
      if (form.type === "one_deposit") {
        if (!form.selectedDeposit) {
          setFormError("Please select a deposit transaction");
          setFormSubmitting(false);
          return;
        }
        // Could add additional validation for deposit refund eligibility
      }

      const res = await fetch(`/api/user/refunds`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uid: user?.uid,
          email: user?.email,
          amount: form.amount,
          type: form.type,
          bankAccountId: form.sendToBank || null,
          depositId: form.selectedDeposit || null,
          reason: form.reason,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to submit refund request");

      Swal.fire("Request submitted", "Your refund request has been submitted for review.", "success");
      closeModal();
      queryClient.invalidateQueries({ queryKey: ["user", "refunds-list"] });
      queryClient.invalidateQueries({ queryKey: ["user", "refunds-summary"] });
    } catch (err) {
      Swal.fire("Error", err.message || "Failed to submit refund request", "error");
    } finally {
      setFormSubmitting(false);
    }
  };

  // Open review step
  const openReviewStep = (refund) => {
    setSelectedRefund(refund);
    setReviewStep(true);
  };

  // Complete review (submit final)
  const completeReview = async () => {
    if (!selectedRefund) return;
    setReviewStep(false);
    setSelectedRefund(null);
    Swal.fire("Under review", "Your refund request is now under review by the admin team.", "info");
  };

  // Cancel review
  const cancelReview = () => {
    setReviewStep(false);
    setSelectedRefund(null);
  };

  if (authLoading) {
    return <div className="py-10 font-medium text-slate-600">Loading refunds...</div>;
  }

  if (!user) {
    return null;
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
        <Card className="orange-card">
          <div className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Available to refund</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{fmt(availableToRefund)}</p>
              </div>
              <div className="h-6 w-6 rounded-lg bg-orange-50 flex items-center justify-center">
                <Plus className="h-4 w-4 text-orange-600" />
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Current wallet balance available for refunds</p>
          </div>
        </Card>

        <Card className="orange-card">
          <div className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">In review</p>
                <p className="mt-1 text-2xl font-bold text-orange-600">{fmt(totalPendingAmount)}</p>
                <p className="mt-1 text-xs text-slate-500">{pending} requests</p>
              </div>
              <div className="h-6 w-6 rounded-lg bg-orange-50 flex items-center justify-center">
                <Clock className="h-4 w-4 text-orange-600" />
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Total amount pending review</p>
          </div>
        </Card>

        <Card className="orange-card">
          <div className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Sent to your bank</p>
                <p className="mt-1 text-2xl font-bold text-emerald-600">{fmt(totalSentToBank)}</p>
                <p className="mt-1 text-xs text-slate-500">{approved} processed</p>
              </div>
              <div className="h-6 w-6 rounded-lg bg-emerald-50 flex items-center justify-center">
                <ArrowUpDown className="h-4 w-4 text-emerald-600" />
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Total amount sent to bank accounts</p>
          </div>
        </Card>

        <Card className="orange-card">
          <div className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Back to your wallet</p>
                <p className="mt-1 text-2xl font-bold text-emerald-600">{fmt(totalBackToWallet)}</p>
                <p className="mt-1 text-xs text-slate-500">${rejected > 0 ? `${rejected} rejected` : "N/A"}</p>
              </div>
              <div className="h-6 w-6 rounded-lg bg-emerald-50 flex items-center justify-center">
                <Check className="h-4 w-4 text-emerald-600" />
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Total amount returned to users' wallets</p>
          </div>
        </Card>
      </div>

      {/* Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-col sm:flex-row gap-4 sm:gap-6">
          {/* Filter Tabs: All, Refunded, Rejected */}
          <div className="flex flex-wrap gap-2">
            <button
              key="all"
              onClick={() => setToolbarState((t) => ({ ...t, filterTab: "all" }))}
              className={`rounded-xl border border-slate-200 bg-${toolbarState.filterTab === "all" ? "orange-50" : "white"} px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 ${toolbarState.filterTab === "all" ? "text-orange-600" : ""} ${toolbarState.filterTab === "all" ? "border-orange-200" : ""}`}
            >
              All <span className={toolbarState.filterTab === "all" ? "text-orange-600" : "text-slate-400"}>({totalRefunds})</span>
            </button>
            <button
              key="refunded"
              onClick={() => setToolbarState((t) => ({ ...t, filterTab: "approved" }))}
              className={`rounded-xl border border-slate-200 bg-${toolbarState.filterTab === "approved" ? "orange-50" : "white"} px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 ${toolbarState.filterTab === "approved" ? "text-orange-600" : ""} ${toolbarState.filterTab === "approved" ? "border-orange-200" : ""}`}
            >
              Refunded <span className={toolbarState.filterTab === "approved" ? "text-orange-600" : "text-slate-400"}>({approved})</span>
            </button>
            <button
              key="rejected"
              onClick={() => setToolbarState((t) => ({ ...t, filterTab: "rejected" }))}
              className={`rounded-xl border border-slate-200 bg-${toolbarState.filterTab === "rejected" ? "orange-50" : "white"} px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 ${toolbarState.filterTab === "rejected" ? "text-orange-600" : ""} ${toolbarState.filterTab === "rejected" ? "border-orange-200" : ""}`}
            >
              Rejected <span className={toolbarState.filterTab === "rejected" ? "text-orange-600" : "text-slate-400"}>({rejected})</span>
            </button>
          </div>

          {/* Search field: Reference, Bank, Account */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search Reference, Bank, Account"
              value={toolbarState.search}
              onChange={(e) => setToolbarState((t) => ({ ...t, search: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500 sm:px-4"
            />
          </div>

          {/* Date filter: All time */}
          <div className="flex items-center gap-2 sm:mr-6">
            <Calendar className="h-4 w-4 text-slate-400" />
            <span className="text-sm text-slate-500">All time</span>
            <button
              type="button"
              onClick={() => setToolbarState((t) => ({ ...t, dateFrom: "", dateTo: "" }))}
              className="ml-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-200"
            >
              Clear
            </button>
          </div>

          {/* Advanced filter, Column settings, Export */}
          <div className="flex items-center gap-2 sm:mr-6">
            <Layout className="h-4 w-4 text-slate-400" />
            <span className="text-sm text-slate-500">Advanced filter</span>
          </div>

          <div className="flex items-center gap-2 sm:mr-6">
            <Layout className="h-4 w-4 text-slate-400" />
            <span className="text-sm text-slate-500">Column settings</span>
          </div>

          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-slate-400" />
            <button
              type="button"
              onClick={() => Swal.fire("Exported", "Refund history exported successfully.", "success")}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-200"
            >
              Export
            </button>
          </div>

          {/* Request a refund button */}
          <button
            type="button"
            onClick={() => openModal("wallet_balance")}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-4 py-1.5 text-sm font-semibold text-white shadow-sm hover:from-orange-700 hover:to-rose-700 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            Request a refund
          </button>
        </div>
      </div>

      {/* Refund History Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm sm:rounded-3xl">
        {isLoading ? (
          <div className="p-8 text-center">
            <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin" />
            <span className="text-slate-500">Loading refund history...</span>
          </div>
        ) : totalRefunds === 0 ? (
          <div className="p-8 text-center text-slate-500">
            <p className="text-sm font-medium">No refunds found</p>
            <p className="mt-1">Try adjusting your filters or request a new refund.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">Request ID</th>
                  <th className="px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">Request Date</th>
                  <th className="px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">Type</th>
                  <th className="px-4 py-2.5 text-right text-[10px] font-semibold uppercase tracking-wider text-slate-600">Amount</th>
                  <th className="px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">Refund To</th>
                  <th className="px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">Reason</th>
                  <th className="px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">Status</th>
                  <th className="px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">Action</th>
                </tr>
              </thead>
              <tbody>
                {(refundsQuery.data?.logs || []).map((refund) => {
                  const amount = Number(refund.amount || 0);
                  const isPositive = amount >= 0;
                  const typeLabel = refund.type === "wallet_balance" ? "To wallet" : "To bank";
                  const status = refund.status || "pending";

                  return (
                    <tr key={refund._id} className="transition hover:bg-slate-50/60">
                      <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-700">
                        {refund._id?.substring(0, 8) || "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {refund.createdAt ? formatDate(refund.createdAt) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${refund.type === "wallet_balance" ? "bg-orange-100 text-orange-600" : "bg-emerald-100 text-emerald-600"}`}>
                          {typeLabel}
                        </span>
                      </td>
                      <td className={`px-4 py-3 text-right font-bold tabular-nums ${isPositive ? "text-emerald-600" : "text-red-600"}`}>
                        {isPositive ? "+" : "-"}${formatMoney(Math.abs(amount))}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {refund.type === "wallet_balance" && refund.bankAccountId
                          ? "Bank Account"
                          : refund.type === "one_deposit" && refund.depositId
                            ? "Deposit"
                            : "—"}
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-500">
                        {refund.reason || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1.5">
                          <Menu className="h-4 w-4 text-slate-400 cursor-pointer" onClick={() => openReviewStep(refund)} />
                          {status !== "rejected" && status !== "approved" && (
                            <X className="h-4 w-4 text-red-400 cursor-pointer" onClick={() => Swal.fire("Rejected", "This refund request will be marked as rejected.", "warning")} />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {refundsQuery.data && totalRefunds > PAGE_SIZE && (
        <div className="flex justify-between items-center px-4 py-3 sm:px-6 lg:px-8">
          <p className="text-xs text-slate-500">Showing {((page - 1) * PAGE_SIZE + 1)}-{Math.min(page * PAGE_SIZE, totalRefunds)} of {totalRefunds} refunds</p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 18l-6-6L7 8" />
              </svg>
              <span className="hidden sm:inline">Previous</span>
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition:hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 18l6-6 6,6" />
              </svg>
              <span className="hidden sm:inline">Next</span>
            </button>
          </div>
        </div>
      )}

      {/* Request a Refund Modal */}
      <div className="fixed inset-0 z-40 hidden items-center justify-center overflow-y-auto bg-black/40 sm:p-4 lg:p-8">
        {modalOpen && (
          <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-md sm:max-w-2xl max-h-[90%] shadow-2xl overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 p-5">
              <h2 className="text-xl font-bold text-slate-900">
                {modalType === "wallet_balance" ? "Request a Refund" : "Refund Against Deposit"}
              </h2>
              <button
                type="button"
                onClick={() => closeModal()}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Tabs */}
            <div className="border-b border-slate-200 p-5 mb-6">
              <button
                type="button"
                onClick={() => setModalType("wallet_balance")}
                className={`text-sm font-medium transition-colors ${
                  modalType === "wallet_balance" ? "text-orange-600 border-b-2 border-orange-600" : "text-slate-500 hover:text-slate-700 border-b-2 border-transparent"
                }`}
              >
                Wallet balance
              </button>
              <button
                type="button"
                onClick={() => setModalType("one_deposit")}
                className={`text-sm font-medium transition-colors ${
                  modalType === "one_deposit" ? "text-orange-600 border-b-2 border-orange-600" : "text-slate-500 hover:text-slate-700 border-b-2 border-transparent"
                }`}
              >
                One deposit
              </button>
            </div>

            {/* Wallet Balance Tab */}
            {modalType === "wallet_balance" && (
              <div className="p-6 space-y-5">
                <div>
                  <label htmlFor="refund-amount" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Amount *
                    <span className="text-slate-400">(Maximum: {fmt(availableToRefund)})</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="refund-amount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={form.amount}
                      onChange={(e) => handleInputChange(e)}
                      name="amount"
                      className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                      aria-describedby="amount-hint"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setForm((prev) => ({ ...prev, amount: String(availableToRefund) }));
                      }}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
                    >
                      Max
                    </button>
                  </div>
                  <p id="amount-hint" className="mt-1.5 text-xs text-slate-500">
                    Minimum: <span className="font-semibold text-slate-700">0.01</span>
                  </p>
                </div>

                <div>
                  <label htmlFor="refund-reason" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Reason *
                  </label>
                  <select
                    id="refund-reason"
                    value={form.reason}
                    onChange={(e) => setReason(e.target.value)}
                    name="reason"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                  >
                    <option value="refund_dropdown_1">Select a reason</option>
                    <option value="service_not_satisfactory">Service not satisfactory</option>
                    <option value="duplicate_payment">Duplicate payment</option>
                    <option value="cancel_subscription">Cancel subscription</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="refund-account-holder" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Account holder name *
                  </label>
                  <input
                    id="refund-account-holder"
                    type="text"
                    value={form.accountHolderName}
                    onChange={(e) => handleInputChange(e)}
                    name="accountHolderName"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    placeholder="John Doe"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="refund-account-number" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Account number *
                  </label>
                  <input
                    id="refund-account-number"
                    type="text"
                    value={form.accountNumber}
                    onChange={(e) => handleInputChange(e)}
                    name="accountNumber"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    placeholder="1234567890"
                    required
                  />
                </div>

                {form.type === "wallet_balance" && (
                  <div>
                    <label htmlFor="refund-branch" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Branch name (optional)
                    </label>
                    <input
                      id="refund-branch"
                      type="text"
                      value={form.branchName}
                      onChange={(e) => handleInputChange(e)}
                      name="branchName"
                      className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                      placeholder="Branch name"
                    />
                  </div>
                )}

                {form.type === "wallet_balance" && (
                  <div>
                    <label htmlFor="refund-note" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Note (optional)
                    </label>
                    <textarea
                      id="refund-note"
                      rows={3}
                      value={form.note}
                      onChange={(e) => handleInputChange(e)}
                      name="note"
                      className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500 resize-y"
                      placeholder="Add a note for the refund (optional)"
                    /></div>
                  )}

                {/* Bank Account Selection */}
                <div>
                  <p className="text-sm font-medium text-slate-700">Send to</p>
                  <select
                    onChange={(e) => {
                      const account = bankAccountsQuery.data?.find((a) => a._id === e.target.value) || null;
                      if (account) {
                        setForm((prev) => ({
                          ...prev,
                          sendToBank: account._id,
                          accountHolderName: account.accountName || "",
                          accountNumber: account.accountNumber || "",
                          branchName: account.branch || "",
                        }));
                      } else {
                        setForm((prev) => ({
                          ...prev,
                          sendToBank: null,
                          accountHolderName: "",
                          accountNumber: "",
                          branchName: "",
                        }));
                      }
                    }}
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                  >
                    <option value="">Select bank account</option>
                    {bankAccountsQuery.data?.map((account) => (
                      <option
                        key={account._id}
                        value={account._id}
                      >
                        {account.bankName} — {account.accountName || "—"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* One Deposit Tab */}
            {modalType === "one_deposit" && (
              <div className="p-6 space-y-5">
                <p className="text-sm font-medium text-slate-700">Select a deposit to refund</p>

                {depositsQuery.isLoading ? (
                  <div className="h-6 w-28 animate-pulse rounded bg-slate-200" />
                ) : depositsQuery.data?.length === 0 ? (
                  <p className="text-slate-500">No deposits found. Make a deposit first.</p>
                ) : (
                  <select
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                  >
                    <option value="">Select a deposit</option>
                    {depositsQuery.data?.map((deposit) => (
                      <option
                        key={deposit._id}
                        value={deposit._id}
                      >
                        {deposit.transactionRef || "No reference"} — ${formatMoney(deposit.creditedUSD || deposit.amount)} USD
                      </option>
                    ))}
                  </select>
                )}

                {form.type === "one_deposit" && form.selectedDeposit && (
                  <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <h3 className="mb-2 text-sm font-bold text-slate-900">Deposit Details</h3>
                    <div className="space-y-2 text-sm text-slate-600">
                      <div>
                        <span className="font-medium">Transaction Ref:</span> {form.selectedDeposit ? "—" : "—"}
                      </div>
                      <div>
                        <span className="font-medium">Amount:</span> ${formatMoney(depositsQuery.data?.find((d) => d._id === form.selectedDeposit)?.creditedUSD || 0)} USD
                      </div>
                      <div>
                        <span className="font-medium">Status:</span> {depositsQuery.data?.find((d) => d._id === form.selectedDeposit)?.status || "—"}
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="deposit-amount" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Refund amount
                  </label>
                  <input
                    id="deposit-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={form.amount}
                    onChange={(e) => handleInputChange(e)}
                    name="amount"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                    readonly
                  />
                  <p className="mt-1.5 text-xs text-slate-500">Amount is fixed based on the selected deposit</p>
                </div>

                <div>
                  <label htmlFor="deposit-reason" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Reason *
                  </label>
                  <select
                    id="deposit-reason"
                    value={form.reason}
                    onChange={(e) => setReason(e.target.value)}
                    name="reason"
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                  >
                    <option value="refund_dropdown_1">Select a reason</option>
                    <option value="service_not_satisfactory">Service not satisfactory</option>
                    <option value="duplicate_payment">Duplicate payment</option>
                    <option value="cancel_subscription">Cancel subscription</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
            )}

            {/* Modal Footer */}
            <div className="border-t border-slate-200 p-6">
              <button
                type="button"
                onClick={() => closeModal()}
                className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50 transition mr-3"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (validateForm()) {
                    // Show review step first
                    setReviewStep(true);
                  }
                }}
                className="flex-1 rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-4 py-3 text-sm font-semibold text-white shadow-md hover:from-orange-700 hover:to-rose-700 transition"
              >
                {reviewStep ? "Submit" : "Review"}
              </button>
            </div>

            {/* Review Step */}
            {reviewStep && selectedRefund && (
              <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50 mt-6">
                <h3 className="mb-4 text font-bold text-slate-900">Review Refund Request</h3>
                <div className="space-y-3 text-sm text-slate-600">
                  <div>
                    <span className="font-medium">Amount:</span> {fmt(form.amount)}
                  </div>
                  <div>
                    <span className="font-medium">Type:</span> {form.type === "wallet_balance" ? "To wallet" : "To deposit"}
                  </div>
                  <div>
                    <span className="font-medium">Reason:</span> {form.reason}
                  </div>
                  {form.type === "wallet_balance" && (
                    <div>
                      <span className="font-medium">Refund To:</span> {form.accountHolderName || "—"}
                    </div>
                  )}
                  <div>
                    <span className="font-medium">Status:</span> Pending review
                  </div>
                </div>
                <div className="flex justify-end mt-6 gap-3">
                  <button
                    type="button"
                    onClick={() => cancelReview()}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => completeReview()}
                    className="rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-md hover:from-orange-700 hover:to-rose-700 transition"
                  >
                    Submit
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// Card component
function Card({ className, children }) {
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${className || ""}`}>
      {children}
    </div>
  );
}