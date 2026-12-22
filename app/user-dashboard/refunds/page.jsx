"use client";

/* eslint-disable react-hooks/set-state-in-effect */
// React Query owns server state; the small effects below only debounce the
// search box and reset pagination when a filter changes (same pattern as the
// other dashboard pages).

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import Swal from "sweetalert2";
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Copy,
  Eye,
  FileImage,
  Hourglass,
  Inbox,
  Info,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import ModalFrame from "@/app/Component/ModalFrame";
import Pagination from "@/app/Component/Pagination";
import RefundProofModal from "@/app/Component/RefundProofModal";
import useSSE from "@/app/Component/Hooks/useSSE";
import { authJson } from "@/lib/authFetch";
import { formatDate, formatDateTime, formatTime } from "@/lib/dateFormat";
import { useUserCurrency } from "../components/UserCurrencyProvider";
import {
  formatAmount,
  formatUsd,
  getDepositDisplayAmounts,
  isGlobalClient,
  usdToUsdt,
  usdtToUsd,
} from "@/lib/currency";
import {
  MAX_REFUND_REASON_LENGTH,
  REFUND_REASON_OPTIONS,
  REFUND_STATUS_LABELS,
  REFUND_TYPES,
  REFUND_TYPE_LABELS,
  expandRefundStatusFilter,
  parseRefundAmount,
  roundMoney,
  toCents,
} from "@/lib/refundConstants";

const PAGE_SIZE = 10;
const PENDING_STATUSES = new Set(expandRefundStatusFilter("pending") || []);

const STATUS_TABS = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

const STATUS_STYLES = {
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  under_review: "bg-sky-50 text-sky-700 ring-sky-200",
  in_review: "bg-sky-50 text-sky-700 ring-sky-200",
  approved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  rejected: "bg-rose-50 text-rose-700 ring-rose-200",
};

const STATUS_DOTS = {
  pending: "bg-amber-500",
  under_review: "bg-sky-500",
  in_review: "bg-sky-500",
  approved: "bg-emerald-500",
  rejected: "bg-rose-500",
};

const FILTER_HEADINGS = {
  all: "All refund requests",
  pending: "Pending refund requests",
  approved: "Approved refund requests",
  rejected: "Rejected refund requests",
};

function formatMoney(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (!Number.isFinite(value) || value <= 0) return "";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

function isPendingStatus(status) {
  return PENDING_STATUSES.has(status);
}

function statusLabel(status, fallback) {
  return REFUND_STATUS_LABELS[status] || fallback || status || "Unknown";
}

function createIdempotencyKey() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    /* fall through to timestamp-based key */
  }
  return `refund-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function maskTail(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (text.length <= 4) return text;
  return `••••${text.slice(-4)}`;
}

function isCryptoAccount(account) {
  return (
    account?.type === "crypto-wallet" ||
    account?.paymentMethodType === "crypto-wallet" ||
    Boolean(account?.network && account?.address && !account?.bankName && !account?.walletName)
  );
}

function describeUserAccount(account) {
  if (isCryptoAccount(account)) {
    const network = account?.network || "";
    const address = account?.address || account?.accountNumber || "";
    const currency = account?.currency || "USDT";
    return {
      id: String(account?._id ?? ""),
      isCrypto: true,
      isMobile: false,
      kindLabel: "Crypto Wallet",
      name: account?.name || (network ? `Crypto Wallet (${network})` : "Crypto Wallet"),
      holder: account?.accountName || "",
      number: String(address || ""),
      address: String(address || ""),
      network,
      currency,
      branch: "",
      referenceId: account?.referenceId || "",
      paymentInstructions: account?.paymentInstructions || "",
    };
  }
  const isMobile =
    account?.type === "mobile-banking" || Boolean(account?.walletName && !account?.bankName);
  const name = isMobile
    ? account?.walletName || account?.bankName || "Mobile banking"
    : account?.bankName || account?.walletName || "Bank account";
  const number = isMobile
    ? account?.walletNo || account?.accountNumber || ""
    : account?.accountNumber || account?.walletNo || "";
  return {
    id: String(account?._id ?? ""),
    isCrypto: false,
    isMobile,
    kindLabel: isMobile ? "Mobile Banking" : "Bank Account",
    name,
    holder: account?.accountName || "",
    number: String(number || ""),
    branch: account?.branch || "",
    referenceId: account?.referenceId || "",
  };
}

function isCryptoDestination(destination) {
  return Boolean(
    destination &&
      (destination.paymentMethodType === "crypto-wallet" ||
        destination.type === "crypto-wallet" ||
        (destination.address && destination.network))
  );
}

function destinationName(destination) {
  if (!destination) return "";
  if (isCryptoDestination(destination)) {
    return (
      destination.bankName ||
      destination.walletName ||
      (destination.network ? `Crypto Wallet (${destination.network})` : "Crypto Wallet")
    );
  }
  return destination.walletName || destination.bankName || destination.accountName || "";
}

function destinationSubtitle(destination) {
  if (!destination) return "";
  if (isCryptoDestination(destination)) {
    return [destination.network, destination.address || destination.accountNumber]
      .filter(Boolean)
      .join(" · ");
  }
  const parts = [];
  if (destination.accountName) parts.push(destination.accountName);
  const number = destination.walletNo || destination.accountNumber;
  if (number) parts.push(number);
  if (destination.branch) parts.push(destination.branch);
  return parts.join(" · ");
}

function refundDestinationLabel(refund) {
  const destination = refund?.destination || refund?.bankDetails;
  if (destination && destinationName(destination)) return destinationName(destination);
  if (refund?.type === REFUND_TYPES.ONE_DEPOSIT) {
    return refund?.depositDetails?.paymentMethod || "Deposit refund";
  }
  return refund?.paymentMethod || "—";
}

function StatusBadge({ status, label }) {
  const tone = STATUS_STYLES[status] || "bg-slate-100 text-slate-600 ring-slate-200";
  const dot = STATUS_DOTS[status] || "bg-slate-400";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${tone}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {label || statusLabel(status)}
    </span>
  );
}

function TypeBadge({ type, label }) {
  const isDeposit = type === REFUND_TYPES.ONE_DEPOSIT;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
        isDeposit
          ? "bg-violet-50 text-violet-700 ring-violet-200"
          : "bg-orange-50 text-orange-700 ring-orange-200"
      }`}
    >
      {label || REFUND_TYPE_LABELS[type] || type || "Refund"}
    </span>
  );
}

function StatCard({ label, value, hint, icon: Icon, tone = "slate", loading = false, prominent = false }) {
  const tones = {
    slate: { chip: "bg-slate-100 text-slate-600", value: "text-slate-900" },
    orange: { chip: "bg-orange-100 text-orange-600", value: "text-orange-600" },
    amber: { chip: "bg-amber-100 text-amber-600", value: "text-amber-600" },
    emerald: { chip: "bg-emerald-100 text-emerald-600", value: "text-emerald-600" },
  };
  const palette = tones[tone] || tones.slate;
  return (
    <article
      className={`min-w-0 rounded-2xl border p-3.5 shadow-sm sm:p-4 lg:p-5 ${
        prominent
          ? "border-orange-200 bg-gradient-to-br from-orange-50 via-white to-rose-50 ring-1 ring-orange-100"
          : "border-orange-100/80 bg-white"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            {label}
          </p>
          {loading ? (
            <div className="mt-2 h-7 w-24 animate-pulse rounded bg-slate-200" aria-hidden="true" />
          ) : (
            <p className={`mt-1.5 text-2xl font-bold tabular-nums tracking-tight sm:text-[28px] ${palette.value}`}>
              {value}
            </p>
          )}
        </div>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${palette.chip}`} aria-hidden="true">
          <Icon size={18} />
        </span>
      </div>
      {loading ? (
        <div className="mt-2 h-4 w-32 animate-pulse rounded bg-slate-100" aria-hidden="true" />
      ) : (
        <p className="mt-2 text-xs text-slate-500">{hint}</p>
      )}
    </article>
  );
}

function DetailField({ label, children, mono = false }) {
  const empty = children === undefined || children === null || children === "";
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd
        className={`mt-0.5 break-words text-[13px] text-slate-800 ${
          mono ? "font-mono text-xs text-slate-600" : ""
        }`}
      >
        {empty ? "—" : children}
      </dd>
    </div>
  );
}

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 flex items-start gap-1 text-[11px] font-medium text-rose-600">
      <AlertCircle size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

const inputClass = (hasError) =>
  `min-h-[42px] w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 ${
    hasError ? "border-rose-300" : "border-slate-200 hover:border-slate-300"
  }`;

// ---------------------------------------------------------------------------
// Request a Refund modal
// ---------------------------------------------------------------------------

function RequestRefundModal({
  user,
  summary,
  onClose,
  onSubmitted,
  bankAccountsQuery,
  depositsQuery,
  claimedDepositIds,
}) {
  const [activeTab, setActiveTab] = useState(REFUND_TYPES.WALLET_BALANCE);
  const [amountInput, setAmountInput] = useState("");
  const [reasonChoice, setReasonChoice] = useState("");
  const [otherReason, setOtherReason] = useState("");
  const [bankAccountId, setBankAccountId] = useState("");
  const [selectedDepositId, setSelectedDepositId] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // One key per modal session: retries replay the same request instead of
  // creating a duplicate claim, while reopening the modal starts fresh.
  const [idempotencyKey] = useState(createIdempotencyKey);
  const submitLockRef = useRef(false);
  const { isGlobal, usdtRate, conversionLabel } = useUserCurrency();
  const globalAccount = summary?.customerType ? isGlobalClient(summary.customerType) : isGlobal;
  const formatDisplayUsd = (usd) =>
    globalAccount ? `${formatAmount(usdToUsdt(Number(usd || 0), usdtRate))} USDT` : `$${formatMoney(usd)}`;
  const usdHint = (usd) => (globalAccount ? ` (≈ ${formatUsd(Number(usd || 0))} USD)` : "");

  const availableRefundAmount = summary ? roundMoney(summary.availableRefundAmount ?? 0) : 0;
  const walletBalance = summary ? roundMoney(summary.walletBalance ?? 0) : 0;
  const pendingRefundAmount = summary ? roundMoney(summary.pendingRefundAmount ?? 0) : 0;

  const accounts = (bankAccountsQuery?.data || [])
    .map(describeUserAccount)
    .filter((account) => !globalAccount || account.isCrypto);
  const selectedAccount = accounts.find((account) => account.id === bankAccountId) || null;

  const eligibleDeposits = (depositsQuery?.data || [])
    .map((deposit) => {
      const id = String(deposit._id ?? "");
      return {
        ...deposit,
        id,
        refundable: roundMoney(deposit.creditedUSD ?? deposit.amount ?? 0),
        alreadyClaimed: claimedDepositIds?.has(id) || false,
      };
    })
    .filter((deposit) => deposit.status === "approved" && deposit.refundable > 0);
  const selectedDeposit =
    eligibleDeposits.find((deposit) => deposit.id === selectedDepositId) || null;
  const selectedDepositDisplay = selectedDeposit
    ? getDepositDisplayAmounts(selectedDeposit, usdtRate)
    : null;
  const depositDisplayUsdt = (deposit) => getDepositDisplayAmounts(deposit, usdtRate).amountUSDT;
  const parsedDisplayAmount = Number(amountInput);
  const convertedPreviewUSD =
    globalAccount && Number.isFinite(parsedDisplayAmount) && parsedDisplayAmount > 0
      ? usdtToUsd(parsedDisplayAmount, usdtRate)
      : null;

  const clearFieldError = (key) => {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const switchTab = (nextTab) => {
    if (submitting || nextTab === activeTab) return;
    if (!Object.values(REFUND_TYPES).includes(nextTab)) return;
    setActiveTab(nextTab);
    setSelectedDepositId("");
    setAmountInput("");
    setFieldErrors({});
    setFormError("");
  };

  const handleTabKeyDown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const nextTab =
      activeTab === REFUND_TYPES.WALLET_BALANCE
        ? REFUND_TYPES.ONE_DEPOSIT
        : REFUND_TYPES.WALLET_BALANCE;
    switchTab(nextTab);
    window.setTimeout(() => {
      document
        .getElementById(
          nextTab === REFUND_TYPES.WALLET_BALANCE ? "refund-tab-wallet" : "refund-tab-deposit"
        )
        ?.focus();
    }, 0);
  };

  const handleAmountChange = (value) => {
    setAmountInput(value);
    clearFieldError("amount");
    setFormError("");
  };

  const handleMaxAmount = () => {
    if (availableRefundAmount <= 0) return;
    handleAmountChange(
      globalAccount
        ? usdToUsdt(availableRefundAmount, usdtRate).toFixed(2)
        : availableRefundAmount.toFixed(2)
    );
  };

  const handleReasonChange = (value) => {
    setReasonChoice(value);
    clearFieldError("reason");
    if (value !== "other") clearFieldError("otherReason");
    setFormError("");
  };

  const handleDepositChange = (value) => {
    setSelectedDepositId(value);
    const deposit = eligibleDeposits.find((item) => item.id === value);
    if (!deposit) {
      setAmountInput("");
    } else if (globalAccount) {
      setAmountInput(depositDisplayUsdt(deposit).toFixed(2));
    } else {
      setAmountInput(deposit.refundable.toFixed(2));
    }
    clearFieldError("depositId");
    clearFieldError("amount");
    setFormError("");
  };

  const validate = () => {
    const errors = {};
    const availableCents = toCents(availableRefundAmount);

    if (activeTab === REFUND_TYPES.WALLET_BALANCE) {
      const check = parseRefundAmount(amountInput);
      if (!check.ok) {
        errors.amount = check.message;
      } else {
        const usdValue = globalAccount ? usdtToUsd(check.amount, usdtRate) : check.amount;
        if (toCents(usdValue) > availableCents) {
          errors.amount = globalAccount
            ? `Amount exceeds your available refund amount of ${formatAmount(usdToUsdt(availableRefundAmount, usdtRate))} USDT (≈ ${formatUsd(availableRefundAmount)} USD).`
            : `Amount exceeds your available refund amount of $${formatMoney(availableRefundAmount)}.`;
        } else if (globalAccount && toCents(usdValue) < 1) {
          errors.amount = "Amount is too small after conversion to USD.";
        }
      }
      if (!bankAccountId) {
        errors.bankAccountId = "Please select a refund destination account.";
      }
    } else {
      if (!selectedDepositId) {
        errors.depositId = "Please select an approved deposit to refund.";
      } else if (!selectedDeposit) {
        errors.depositId = "The selected deposit is no longer eligible for a refund.";
      } else if (selectedDeposit.alreadyClaimed) {
        errors.depositId = "A refund request for this deposit already exists.";
      } else {
        const check = parseRefundAmount(amountInput);
        if (!check.ok) {
          errors.amount = check.message;
        } else if (
          globalAccount
            ? check.cents !== toCents(depositDisplayUsdt(selectedDeposit))
            : check.cents !== toCents(selectedDeposit.refundable)
        ) {
          errors.amount = "The refund amount must match the selected deposit's refundable amount.";
        } else if (toCents(selectedDeposit.refundable) > availableCents) {
          errors.amount = globalAccount
            ? `This deposit refund of ${formatAmount(usdToUsdt(selectedDeposit.refundable, usdtRate))} USDT (≈ ${formatUsd(selectedDeposit.refundable)} USD) exceeds your available refund amount of ${formatAmount(usdToUsdt(availableRefundAmount, usdtRate))} USDT (≈ ${formatUsd(availableRefundAmount)} USD).`
            : `This deposit refund of $${formatMoney(selectedDeposit.refundable)} exceeds your available refund amount of $${formatMoney(availableRefundAmount)}.`;
        }
      }
    }

    if (!reasonChoice) {
      errors.reason = "Please select a reason for this refund.";
    } else if (reasonChoice === "other") {
      const text = otherReason.trim();
      if (!text) {
        errors.otherReason = "Please describe the reason for this refund.";
      } else if (text.length > MAX_REFUND_REASON_LENGTH) {
        errors.otherReason = `Reason must be ${MAX_REFUND_REASON_LENGTH} characters or fewer.`;
      }
    }

    return errors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitLockRef.current || submitting) return;

    if (!summary) {
      setFormError("Your refund summary is not available yet. Please close this dialog and try again.");
      return;
    }

    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please review the highlighted fields before submitting.");
      const focusOrder = [
        ["amount", "refund-amount-input"],
        ["depositId", "refund-deposit-select"],
        ["bankAccountId", "refund-bank-account"],
        ["reason", "refund-reason"],
        ["otherReason", "refund-other-reason"],
      ];
      const first = focusOrder.find(([key]) => errors[key]);
      if (first) {
        window.setTimeout(() => document.getElementById(first[1])?.focus(), 50);
      }
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setFormError("");

    const reason = reasonChoice === "other" ? otherReason.trim() : reasonChoice;
    let submitAmount = amountInput.trim();
    if (globalAccount) {
      if (activeTab === REFUND_TYPES.ONE_DEPOSIT && selectedDeposit) {
        // One-deposit refunds are fixed to the stored USD refundable amount.
        submitAmount = selectedDeposit.refundable.toFixed(2);
      } else {
        const check = parseRefundAmount(amountInput);
        if (check.ok) submitAmount = usdtToUsd(check.amount, usdtRate).toFixed(2);
      }
    }
    const payload = {
      type: activeTab,
      amount: submitAmount,
      reason,
      idempotencyKey,
      bankAccountId: bankAccountId || null,
      ...(activeTab === REFUND_TYPES.ONE_DEPOSIT ? { depositId: selectedDepositId } : {}),
    };

    try {
      const { ok, data, status } = await authJson(
        "/api/user/refunds",
        { method: "POST", body: JSON.stringify(payload) },
        user
      );
      if (!ok || !data?.success) {
        const error = new Error(data?.message || "Failed to submit the refund request.");
        error.status = status;
        error.code = data?.code;
        throw error;
      }

      const refund = data.refund || {};
      const replayed = Boolean(data.replayed);
      const requestId = refund.requestId || "";
      const refundAmountUSD = Number(refund.amount ?? submitAmount ?? 0);
      const amountLabel = globalAccount
        ? `${formatAmount(usdToUsdt(refundAmountUSD, usdtRate))} USDT (≈ ${formatUsd(refundAmountUSD)} USD)`
        : `$${formatMoney(refund.amount ?? amountInput)}`;

      // Parent closes this modal, refreshes data and shows the inline notice.
      onSubmitted({ refund, replayed });

      await Swal.fire({
        icon: "success",
        title: replayed ? "Request already submitted" : "Refund request submitted",
        text: `${replayed ? "We found your existing refund request." : "Your refund request was submitted successfully."}${
          requestId ? ` Request ID: ${requestId}.` : ""
        } Amount: ${amountLabel}. Status: Pending review.`,
        confirmButtonColor: "#ea580c",
      });
    } catch (error) {
      submitLockRef.current = false;
      setSubmitting(false);
      setFormError(error?.message || "Failed to submit the refund request. Please try again.");
    }
  };

  const requestClose = () => {
    if (submitting) return;
    onClose();
  };

  const walletTab = activeTab === REFUND_TYPES.WALLET_BALANCE;
  const amountError = fieldErrors.amount || "";
  const depositExceedsAvailable =
    !walletTab &&
    selectedDeposit &&
    toCents(selectedDeposit.refundable) > toCents(availableRefundAmount);

  return (
    <ModalFrame
      onClose={requestClose}
      closeDisabled={submitting}
      labelledBy="request-refund-title"
      className="max-w-2xl"
      initialFocusSelector="#refund-amount-input"
    >
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-orange-600">
            Refund Request
          </p>
          <h2 id="request-refund-title" className="mt-0.5 text-lg font-bold text-slate-900">
            Request a Refund
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Submit a claim for review. Your wallet balance is only deducted after admin approval.
          </p>
        </div>
        <button
          type="button"
          onClick={requestClose}
          disabled={submitting}
          aria-label="Close refund request dialog"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 disabled:opacity-50"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>

      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          {/* Accessible tabs */}
          <div
            role="tablist"
            aria-label="Refund type"
            onKeyDown={handleTabKeyDown}
            className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
          >
            {[
              { key: REFUND_TYPES.WALLET_BALANCE, label: "Wallet Balance", id: "refund-tab-wallet" },
              { key: REFUND_TYPES.ONE_DEPOSIT, label: "One Deposit", id: "refund-tab-deposit" },
            ].map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  id={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={active ? "refund-tab-panel" : undefined}
                  tabIndex={active ? 0 : -1}
                  onClick={() => switchTab(tab.key)}
                  className={`min-h-[40px] rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                    active
                      ? "bg-white text-orange-600 shadow-sm ring-1 ring-orange-200"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div
            id="refund-tab-panel"
            role="tabpanel"
            aria-labelledby={walletTab ? "refund-tab-wallet" : "refund-tab-deposit"}
            className="space-y-4"
          >
            {walletTab ? (
              <>
                <div className="rounded-xl border border-orange-100 bg-orange-50/60 px-3.5 py-3 text-xs text-slate-600">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Wallet balance:{" "}
                      <strong className="font-semibold tabular-nums text-slate-800">
                        {formatDisplayUsd(walletBalance)}
                      </strong>
                      {globalAccount ? (
                        <span className="text-slate-500"> (≈ {formatUsd(walletBalance)} USD)</span>
                      ) : null}
                      <span className="mx-1.5 text-slate-300">−</span>
                      Pending claims:{" "}
                      <strong className="font-semibold tabular-nums text-slate-800">
                        {formatDisplayUsd(pendingRefundAmount)}
                      </strong>
                      {globalAccount ? (
                        <span className="text-slate-500"> (≈ {formatUsd(pendingRefundAmount)} USD)</span>
                      ) : null}
                    </span>
                    <span
                      className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-orange-700 ring-1 ring-orange-200"
                      title={globalAccount ? `≈ ${formatUsd(availableRefundAmount)} USD` : undefined}
                    >
                      Available: {formatDisplayUsd(availableRefundAmount)}
                      {globalAccount ? ` (≈ ${formatUsd(availableRefundAmount)} USD)` : ""}
                    </span>
                  </div>
                  {globalAccount ? (
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      {conversionLabel} · Refund amounts are entered in USDT and stored in USD equivalent.
                    </p>
                  ) : null}
                </div>

                {availableRefundAmount <= 0 ? (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                    <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <p>
                      You have no available refund amount right now. Pending refund claims hold
                      wallet funds until an admin reviews them.
                    </p>
                  </div>
                ) : null}

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="refund-amount-input" className="text-xs font-semibold text-slate-700">
                      Refund amount{globalAccount ? " (USDT)" : ""} <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleMaxAmount}
                      disabled={availableRefundAmount <= 0 || submitting}
                      title={globalAccount ? `≈ ${formatUsd(availableRefundAmount)} USD` : undefined}
                      className="rounded-lg border border-orange-200 bg-white px-2.5 py-1 text-[11px] font-bold text-orange-700 transition hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Use max ({formatDisplayUsd(availableRefundAmount)})
                    </button>
                  </div>
                  <div className="relative">
                    {!globalAccount ? (
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                        $
                      </span>
                    ) : null}
                    <input
                      id="refund-amount-input"
                      name="amount"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      value={amountInput}
                      onChange={(event) => handleAmountChange(event.target.value)}
                      disabled={submitting}
                      aria-invalid={Boolean(amountError)}
                      aria-describedby={`refund-amount-hint${amountError ? " refund-amount-error" : ""}`}
                      className={`${inputClass(Boolean(amountError))} ${globalAccount ? "pr-16" : "pl-7"} font-semibold tabular-nums`}
                    />
                    {globalAccount ? (
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                        USDT
                      </span>
                    ) : null}
                  </div>
                  <p id="refund-amount-hint" className="mt-1 text-[11px] text-slate-500">
                    {globalAccount
                      ? `Enter a positive USDT amount with up to 2 decimal places. Minimum 0.01 USDT. ${conversionLabel}.`
                      : "Enter a positive amount with up to 2 decimal places. Minimum $0.01."}
                  </p>
                  {convertedPreviewUSD !== null ? (
                    <p className="mt-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
                      ≈ {formatUsd(convertedPreviewUSD)} USD at {conversionLabel}
                    </p>
                  ) : null}
                  <FieldError id="refund-amount-error" message={amountError} />
                </div>
              </>
            ) : (
              <>
                <div className="rounded-xl border border-violet-100 bg-violet-50/60 px-3.5 py-3 text-xs text-slate-600">
                  Select an approved deposit. The refund amount is fixed to that deposit&apos;s
                  credited amount.
                  {globalAccount ? (
                    <span className="mt-1 block text-[11px] text-slate-500">
                      {conversionLabel} · Refund is fixed to the deposit&apos;s USD amount and displayed in USDT.
                    </span>
                  ) : null}
                </div>

                {depositsQuery?.isLoading ? (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-500" role="status">
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    Loading your deposits…
                  </div>
                ) : depositsQuery?.isError ? (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                    <span className="flex items-center gap-1.5">
                      <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                      {depositsQuery.error?.message || "Failed to load your deposits."}
                    </span>
                    <button
                      type="button"
                      onClick={() => depositsQuery.refetch?.()}
                      className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-100"
                    >
                      Retry
                    </button>
                  </div>
                ) : eligibleDeposits.length === 0 ? (
                  <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                    <Info size={14} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <p>No approved deposits are available to refund yet.</p>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="refund-deposit-select" className="mb-1 block text-xs font-semibold text-slate-700">
                      Select deposit <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id="refund-deposit-select"
                      value={selectedDepositId}
                      onChange={(event) => handleDepositChange(event.target.value)}
                      disabled={submitting}
                      aria-invalid={Boolean(fieldErrors.depositId)}
                      aria-describedby={fieldErrors.depositId ? "refund-deposit-error" : undefined}
                      className={inputClass(Boolean(fieldErrors.depositId))}
                    >
                      <option value="">Select an approved deposit</option>
                      {eligibleDeposits.map((deposit) => (
                        <option key={deposit.id} value={deposit.id} disabled={deposit.alreadyClaimed}>
                          {deposit.transactionRef || "No transaction ID"} —{" "}
                          {globalAccount
                            ? `${formatAmount(depositDisplayUsdt(deposit))} USDT (≈ ${formatUsd(deposit.refundable)} USD)`
                            : `$${formatMoney(deposit.refundable)}`}
                          {deposit.alreadyClaimed ? " (already requested)" : ""}
                        </option>
                      ))}
                    </select>
                    <FieldError id="refund-deposit-error" message={fieldErrors.depositId} />
                  </div>
                )}

                {selectedDeposit ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <h3 className="text-xs font-semibold text-slate-800">Selected deposit</h3>
                    <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-3">
                      <DetailField label="Transaction ID" mono>
                        {selectedDeposit.transactionRef}
                      </DetailField>
                      <DetailField label="Payment method">
                        {selectedDeposit.paymentMethod}
                      </DetailField>
                      <DetailField label="Account">{selectedDeposit.account}</DetailField>
                      {globalAccount && selectedDeposit.network ? (
                        <DetailField label="Network">{selectedDeposit.network}</DetailField>
                      ) : null}
                      <DetailField label="Deposit amount">
                        {globalAccount && selectedDepositDisplay ? (
                          <>
                            <span className="block">{formatAmount(selectedDepositDisplay.amountUSDT)} USDT</span>
                            <span className="block text-[10px] text-slate-400 tabular-nums">
                              ≈ {formatUsd(selectedDepositDisplay.usdAmount)} USD
                            </span>
                          </>
                        ) : (
                          `$${formatMoney(selectedDeposit.amount)}`
                        )}
                      </DetailField>
                      <DetailField label="Refundable amount">
                        <span className="block font-semibold text-slate-900">
                          {globalAccount && selectedDepositDisplay
                            ? `${formatAmount(selectedDepositDisplay.amountUSDT)} USDT`
                            : `$${formatMoney(selectedDeposit.refundable)}`}
                        </span>
                        {globalAccount ? (
                          <span className="block text-[10px] text-slate-400 tabular-nums">
                            ≈ {formatUsd(selectedDeposit.refundable)} USD
                          </span>
                        ) : null}
                      </DetailField>
                      <DetailField label="Approved">
                        {formatDateTime(selectedDeposit.approvedAt || selectedDeposit.createdAt)}
                      </DetailField>
                    </dl>
                  </div>
                ) : null}

                <div>
                  <label htmlFor="refund-amount-input" className="mb-1 block text-xs font-semibold text-slate-700">
                    Refund amount (fixed by deposit{globalAccount ? " · USDT" : ""})
                  </label>
                  <div className="relative">
                    {!globalAccount ? (
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400">
                        $
                      </span>
                    ) : null}
                    <input
                      id="refund-amount-input"
                      name="amount"
                      type="text"
                      readOnly
                      value={amountInput}
                      placeholder="Select a deposit to set the amount"
                      aria-readonly="true"
                      aria-invalid={Boolean(amountError) || depositExceedsAvailable}
                      aria-describedby={`refund-amount-hint${amountError ? " refund-amount-error" : ""}`}
                      className={`${inputClass(Boolean(amountError) || depositExceedsAvailable)} cursor-default bg-slate-50 ${globalAccount ? "pr-16" : "pl-7"} font-semibold tabular-nums`}
                    />
                    {globalAccount ? (
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                        USDT
                      </span>
                    ) : null}
                  </div>
                  <p id="refund-amount-hint" className="mt-1 text-[11px] text-slate-500">
                    Available refund amount: {formatDisplayUsd(availableRefundAmount)}
                    {globalAccount ? ` (≈ ${formatUsd(availableRefundAmount)} USD).` : "."}
                  </p>
                  {depositExceedsAvailable && !amountError ? (
                    <p role="alert" className="mt-1 flex items-start gap-1 text-[11px] font-medium text-rose-600">
                      <AlertCircle size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                      {globalAccount
                        ? `This deposit's refundable amount of ${formatDisplayUsd(selectedDeposit?.refundable || 0)} (≈ ${formatUsd(selectedDeposit?.refundable || 0)} USD) exceeds your available refund amount of ${formatDisplayUsd(availableRefundAmount)} (≈ ${formatUsd(availableRefundAmount)} USD).`
                        : `This deposit's refundable amount exceeds your available refund amount of $${formatMoney(availableRefundAmount)}.`}
                    </p>
                  ) : null}
                  <FieldError id="refund-amount-error" message={amountError} />
                </div>
              </>
            )}

            {/* Reason */}
            <div>
              <label htmlFor="refund-reason" className="mb-1 block text-xs font-semibold text-slate-700">
                Reason for refund <span className="text-rose-500">*</span>
              </label>
              <select
                id="refund-reason"
                value={reasonChoice}
                onChange={(event) => handleReasonChange(event.target.value)}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.reason)}
                aria-describedby={fieldErrors.reason ? "refund-reason-error" : undefined}
                className={inputClass(Boolean(fieldErrors.reason))}
              >
                <option value="">Select a reason</option>
                {REFUND_REASON_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldError id="refund-reason-error" message={fieldErrors.reason} />
            </div>

            {reasonChoice === "other" ? (
              <div>
                <label htmlFor="refund-other-reason" className="mb-1 block text-xs font-semibold text-slate-700">
                  Describe the reason <span className="text-rose-500">*</span>
                </label>
                <textarea
                  id="refund-other-reason"
                  rows={3}
                  maxLength={MAX_REFUND_REASON_LENGTH}
                  value={otherReason}
                  onChange={(event) => {
                    setOtherReason(event.target.value);
                    clearFieldError("otherReason");
                    setFormError("");
                  }}
                  disabled={submitting}
                  placeholder="Tell us why you are requesting this refund"
                  aria-invalid={Boolean(fieldErrors.otherReason)}
                  aria-describedby={fieldErrors.otherReason ? "refund-other-reason-error" : undefined}
                  className={`${inputClass(Boolean(fieldErrors.otherReason))} resize-y`}
                />
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>This will be shared with the admin reviewing your request.</span>
                  <span className="tabular-nums">
                    {otherReason.trim().length}/{MAX_REFUND_REASON_LENGTH}
                  </span>
                </div>
                <FieldError id="refund-other-reason-error" message={fieldErrors.otherReason} />
              </div>
            ) : null}

            {/* Destination account */}
            <div>
              <label htmlFor="refund-bank-account" className="mb-1 block text-xs font-semibold text-slate-700">
                Refund destination account{" "}
                {walletTab ? <span className="text-rose-500">*</span> : <span className="font-normal text-slate-400">(optional)</span>}
              </label>
              {bankAccountsQuery?.isLoading ? (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-500" role="status">
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  Loading your bank accounts…
                </div>
              ) : bankAccountsQuery?.isError ? (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  <span className="flex items-center gap-1.5">
                    <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                    {bankAccountsQuery.error?.message || "Failed to load your bank accounts."}
                  </span>
                  <button
                    type="button"
                    onClick={() => bankAccountsQuery.refetch?.()}
                    className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-100"
                  >
                    Retry
                  </button>
                </div>
              ) : accounts.length === 0 ? (
                <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                  <Landmark size={14} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                  <p>
                    {globalAccount
                      ? "No crypto wallet accounts are linked to your profile yet. Please contact support to add a refund destination wallet."
                      : "No bank or mobile banking accounts are linked to your profile yet. Please contact support to add a refund destination account."}
                  </p>
                </div>
              ) : (
                <>
                  <select
                    id="refund-bank-account"
                    value={bankAccountId}
                    onChange={(event) => {
                      setBankAccountId(event.target.value);
                      clearFieldError("bankAccountId");
                      setFormError("");
                    }}
                    disabled={submitting}
                    aria-invalid={Boolean(fieldErrors.bankAccountId)}
                    aria-describedby={`refund-bank-hint${fieldErrors.bankAccountId ? " refund-bank-error" : ""}`}
                    className={inputClass(Boolean(fieldErrors.bankAccountId))}
                  >
                    <option value="">
                      {walletTab
                        ? globalAccount
                          ? "Select a crypto wallet account"
                          : "Select a bank / mobile banking account"
                        : "No destination account (optional)"}
                    </option>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                        {account.holder ? ` — ${account.holder}` : ""}
                        {account.number ? ` (${maskTail(account.number)})` : ""} · {account.kindLabel}
                      </option>
                    ))}
                  </select>
                  <p id="refund-bank-hint" className="mt-1 text-[11px] text-slate-500">
                    The admin will send the approved refund to this account.
                  </p>
                  <FieldError id="refund-bank-error" message={fieldErrors.bankAccountId} />

                  {selectedAccount ? (
                    <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {selectedAccount.name}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {selectedAccount.isCrypto
                              ? [selectedAccount.network, selectedAccount.address]
                                  .filter(Boolean)
                                  .join(" · ") || "—"
                              : [selectedAccount.holder, selectedAccount.number]
                                  .filter(Boolean)
                                  .join(" · ") || "—"}
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600 ring-1 ring-slate-200">
                          {selectedAccount.isMobile || selectedAccount.isCrypto ? (
                            <Wallet size={11} aria-hidden="true" />
                          ) : (
                            <Landmark size={11} aria-hidden="true" />
                          )}
                          {selectedAccount.kindLabel}
                        </span>
                      </div>
                      {selectedAccount.isCrypto ? (
                        <>
                          <p className="mt-1.5 text-[11px] text-slate-500">
                            {[
                              selectedAccount.currency && `Currency: ${selectedAccount.currency}`,
                              selectedAccount.referenceId && `Reference: ${selectedAccount.referenceId}`,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          {selectedAccount.paymentInstructions ? (
                            <p className="mt-1 text-[11px] text-slate-500">
                              {selectedAccount.paymentInstructions}
                            </p>
                          ) : null}
                        </>
                      ) : selectedAccount.branch || selectedAccount.referenceId ? (
                        <p className="mt-1.5 text-[11px] text-slate-500">
                          {[
                            selectedAccount.branch && `Branch: ${selectedAccount.branch}`,
                            selectedAccount.referenceId && `Reference: ${selectedAccount.referenceId}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>

        <footer className="border-t border-slate-100 px-5 py-4 sm:px-6">
          {formError ? (
            <div
              role="alert"
              className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="break-words">{formError}</span>
            </div>
          ) : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] text-slate-500">
              Your wallet balance is not deducted when you submit.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={requestClose}
                disabled={submitting}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 sm:flex-initial"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !summary}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:from-orange-700 hover:to-rose-700 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-initial"
              >
                {submitting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    Submitting…
                  </>
                ) : (
                  "Submit Refund Request"
                )}
              </button>
            </div>
          </div>
        </footer>
      </form>
    </ModalFrame>
  );
}

// ---------------------------------------------------------------------------
// Refund details modal (client)
// ---------------------------------------------------------------------------

function RefundDetailsModal({ initialRefund, user, onClose, onViewProof }) {
  const [refund, setRefund] = useState(initialRefund);
  const [refreshing, setRefreshing] = useState(true);
  const { dashboard, isGlobal, usdtRate, conversionLabel } = useUserCurrency();
  const globalAccount = dashboard
    ? isGlobal
    : refund?.customerType
      ? isGlobalClient(refund.customerType)
      : isGlobal;
  const formatDisplayUsd = (usd) =>
    globalAccount ? `${formatAmount(usdToUsdt(Number(usd || 0), usdtRate))} USDT` : `$${formatMoney(usd)}`;
  const usdHint = (usd) => (globalAccount ? ` (≈ ${formatUsd(Number(usd || 0))} USD)` : "");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { ok, data } = await authJson(
          `/api/user/refunds/${encodeURIComponent(initialRefund._id)}`,
          {},
          user
        );
        if (!cancelled && ok && data?.success && data.refund) {
          setRefund(data.refund);
        }
      } catch {
        /* keep the row data already on screen */
      } finally {
        if (!cancelled) setRefreshing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialRefund._id, user]);

  const pending = isPendingStatus(refund.status);
  const approved = refund.status === "approved";
  const rejected = refund.status === "rejected";
  const destination = refund.destination || refund.bankDetails;
  const destinationIsCrypto = isCryptoDestination(destination);
  const deposit = refund.depositDetails;
  const depositDisplay = deposit ? getDepositDisplayAmounts(deposit, usdtRate) : null;
  const proof = refund.proof;
  const hasProof = Boolean(proof?.available || refund.hasProof);

  return (
    <ModalFrame onClose={onClose} labelledBy="refund-detail-title" className="max-w-2xl">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-orange-600">
            Refund Request
          </p>
          <h2 id="refund-detail-title" className="mt-0.5 truncate text-base font-semibold text-slate-900">
            {refund.requestId || "Refund details"}
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Submitted {formatDateTime(refund.submittedAt || refund.createdAt) || "—"}</span>
            {refreshing ? (
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Loader2 size={11} className="animate-spin" aria-hidden="true" /> Updating…
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <StatusBadge status={refund.status} label={refund.statusLabel} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close refund details"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {pending ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800">
            <Hourglass size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Awaiting admin review.</span> Your wallet balance has
              not been deducted. {formatDisplayUsd(refund.amount)}
              {usdHint(refund.amount)} is held against your available refund amount until this
              request is reviewed.
            </p>
          </div>
        ) : approved ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-800">
            <BadgeCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Refund approved.</span> {formatDisplayUsd(refund.amount)}
              {usdHint(refund.amount)} was deducted from your wallet balance
              {refund.approvedAt ? ` on ${formatDateTime(refund.approvedAt)}` : ""}.
            </p>
          </div>
        ) : rejected ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800">
            <XCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Refund rejected.</span> No amount was deducted from
              your wallet balance and the held amount has been released.
            </p>
          </div>
        ) : null}

        <section aria-label="Refund summary" className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Amount</p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums text-slate-900">
                {formatDisplayUsd(refund.amount)}
              </p>
              {globalAccount ? (
                <p className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                  ≈ {formatUsd(refund.amount)} USD · {conversionLabel}
                </p>
              ) : null}
            </div>
            <TypeBadge type={refund.type} label={refund.typeLabel} />
          </div>
          <dl className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            <DetailField label="Request ID" mono>
              {refund.requestId}
            </DetailField>
            <DetailField label="Submitted">
              {formatDateTime(refund.submittedAt || refund.createdAt)}
            </DetailField>
            <DetailField label="Last updated">{formatDateTime(refund.updatedAt)}</DetailField>
            <DetailField label="Reason">{refund.reasonLabel || refund.reason}</DetailField>
            {refund.approvedAt ? (
              <DetailField label="Approved at">{formatDateTime(refund.approvedAt)}</DetailField>
            ) : null}
            {refund.rejectedAt ? (
              <DetailField label="Rejected at">{formatDateTime(refund.rejectedAt)}</DetailField>
            ) : null}
            {!refund.approvedAt && !refund.rejectedAt && refund.reviewedAt ? (
              <DetailField label="Reviewed at">{formatDateTime(refund.reviewedAt)}</DetailField>
            ) : null}
            {refund.approverName || refund.approverEmail ? (
              <DetailField label="Reviewed by">
                {[refund.approverName, refund.approverEmail].filter(Boolean).join(" · ")}
              </DetailField>
            ) : null}
          </dl>
        </section>

        {rejected && refund.rejectionReason ? (
          <section aria-label="Rejection reason" className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
            <h3 className="text-[10px] font-semibold uppercase tracking-wide text-rose-500">
              Reason for rejection
            </h3>
            <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-rose-900">
              {refund.rejectionReason}
            </p>
          </section>
        ) : null}

        {refund.adminNote ? (
          <section aria-label="Admin note" className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
            <h3 className="text-[10px] font-semibold uppercase tracking-wide text-sky-600">
              Admin note
            </h3>
            <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-slate-700">
              {refund.adminNote}
            </p>
          </section>
        ) : null}

        {destination ? (
          <section aria-label="Refund destination" className="rounded-xl border border-slate-200 bg-white p-3.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              {destinationIsCrypto ? (
                <Wallet size={13} className="text-slate-400" aria-hidden="true" />
              ) : (
                <Landmark size={13} className="text-slate-400" aria-hidden="true" />
              )}
              Refund destination
            </h3>
            {destinationIsCrypto ? (
              <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                <DetailField label="Account type">Crypto Wallet</DetailField>
                <DetailField label="Network">{destination.network}</DetailField>
                <DetailField label="Currency">{destination.currency || "USDT"}</DetailField>
                <DetailField label="Wallet address" mono>
                  {destination.address || destination.accountNumber}
                </DetailField>
                <DetailField label="Reference">{destination.referenceId}</DetailField>
                {destination.paymentInstructions ? (
                  <DetailField label="Payment instructions">{destination.paymentInstructions}</DetailField>
                ) : null}
              </dl>
            ) : (
              <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                <DetailField label="Account type">
                  {destination.paymentMethodType === "mobile-banking" || destination.walletName
                    ? "Mobile Banking"
                    : "Bank Account"}
                </DetailField>
                <DetailField label={destination.walletName ? "Wallet name" : "Bank name"}>
                  {destination.walletName || destination.bankName}
                </DetailField>
                <DetailField label="Account holder">{destination.accountName}</DetailField>
                <DetailField label={destination.walletNo ? "Wallet number" : "Account number"} mono>
                  {destination.walletNo || destination.accountNumber}
                </DetailField>
                <DetailField label="Branch">{destination.branch}</DetailField>
                <DetailField label="Reference">{destination.referenceId}</DetailField>
              </dl>
            )}
          </section>
        ) : null}

        {deposit ? (
          <section aria-label="Deposit details" className="rounded-xl border border-slate-200 bg-white p-3.5">
            <h3 className="text-xs font-semibold text-slate-800">Deposit details</h3>
            {depositDisplay?.isGlobal ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                {conversionLabel} · Displayed in USDT with USD equivalent
              </p>
            ) : null}
            <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              <DetailField label="Transaction ID" mono>
                {deposit.transactionRef}
              </DetailField>
              <DetailField label="Payment method">{deposit.paymentMethod}</DetailField>
              <DetailField label="Account">{deposit.account}</DetailField>
              {depositDisplay?.isGlobal && deposit.network ? (
                <DetailField label="Network">{deposit.network}</DetailField>
              ) : null}
              <DetailField label="Deposit amount">
                {depositDisplay?.isGlobal ? (
                  <>
                    <span className="block">{formatAmount(depositDisplay.amountUSDT)} USDT</span>
                    <span className="block text-[10px] text-slate-400 tabular-nums">
                      ≈ {formatUsd(depositDisplay.usdAmount)} USD
                    </span>
                  </>
                ) : (
                  `$${formatMoney(deposit.amount)}`
                )}
              </DetailField>
              <DetailField label="Credited (USD)">
                {deposit.creditedUSD != null ? `$${formatMoney(deposit.creditedUSD)}` : "—"}
              </DetailField>
              <DetailField label="Approved at">{formatDateTime(deposit.approvedAt)}</DetailField>
            </dl>
          </section>
        ) : null}

        {hasProof ? (
          <section aria-label="Payment proof" className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-600 ring-1 ring-emerald-200">
                  <FileImage size={16} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-xs font-semibold text-slate-800">Payment proof</h3>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    {proof?.name || "payment-proof"}
                    {proof?.size ? ` · ${formatBytes(proof.size)}` : ""}
                  </p>
                  {proof?.uploadedAt ? (
                    <p className="text-[11px] text-slate-400">
                      Uploaded {formatDateTime(proof.uploadedAt)}
                      {proof?.uploadedByName ? ` by ${proof.uploadedByName}` : ""}
                    </p>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onViewProof(refund)}
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-50"
              >
                <Eye size={13} aria-hidden="true" />
                View Payment Proof
              </button>
            </div>
          </section>
        ) : null}
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Close
        </button>
        {hasProof ? (
          <button
            type="button"
            onClick={() => onViewProof(refund)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:from-orange-700 hover:to-rose-700"
          >
            <FileImage size={14} aria-hidden="true" />
            View Payment Proof
          </button>
        ) : null}
      </footer>
    </ModalFrame>
  );
}

// ---------------------------------------------------------------------------
// Loading skeleton
// ---------------------------------------------------------------------------

function RefundListSkeleton() {
  return (
    <div role="status" aria-label="Loading refund requests">
      <div className="divide-y divide-slate-100 md:hidden">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="animate-pulse space-y-2.5 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5">
                <div className="h-4 w-28 rounded bg-slate-200" />
                <div className="h-3 w-36 rounded bg-slate-100" />
              </div>
              <div className="h-6 w-20 rounded-full bg-slate-100" />
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 px-2.5 py-2">
              {Array.from({ length: 3 }).map((_, j) => (
                <div key={j} className="h-8 rounded bg-slate-100" />
              ))}
            </div>
            <div className="h-8 w-28 rounded-lg bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="hidden md:block">
        <table className="w-full min-w-[920px] border-collapse">
          <thead className="border-b border-slate-200 bg-slate-50/90">
            <tr>
              {["Request ID", "Submitted", "Type", "Amount", "Refund To", "Reason", "Status", "Action"].map(
                (heading) => (
                  <th
                    key={heading}
                    scope="col"
                    className="whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500"
                  >
                    {heading}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Array.from({ length: 4 }).map((_, i) => (
              <tr key={i} className="animate-pulse">
                {Array.from({ length: 8 }).map((_, j) => (
                  <td key={j} className="px-4 py-3.5">
                    <div className={`h-4 rounded bg-slate-100 ${j === 0 ? "w-24" : j === 1 ? "w-20" : "w-16"}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function RefundsPage() {
  const { user, loading: authLoading } = useAuth();
  const { dashboard, isLoading: currencyLoading, isGlobal, usdtRate, conversionLabel } = useUserCurrency();
  const currencyPending = currencyLoading && !dashboard;
  const uid = user?.uid;
  const queryClient = useQueryClient();
  const seenRefundNotificationsRef = useRef(new Set());

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [notice, setNotice] = useState("");
  const [requestOpen, setRequestOpen] = useState(false);
  const [detailRefund, setDetailRefund] = useState(null);
  const [proofRefund, setProofRefund] = useState(null);

  // --- Queries -------------------------------------------------------------
  const summaryQuery = useQuery({
    queryKey: ["user", "refunds", "summary", uid],
    queryFn: async () => {
      const { ok, data } = await authJson("/api/user/refunds/summary", {}, user);
      if (!ok || !data?.success) throw new Error(data?.message || "Failed to load refund summary.");
      return data;
    },
    enabled: Boolean(uid),
    refetchOnWindowFocus: true,
  });

  const listQuery = useQuery({
    queryKey: [
      "user",
      "refunds",
      "list",
      uid,
      { page, status: statusFilter, type: typeFilter, search },
    ],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
      if (statusFilter && statusFilter !== "all") params.set("status", statusFilter);
      if (typeFilter) params.set("type", typeFilter);
      if (search) params.set("search", search);
      const { ok, data } = await authJson(`/api/user/refunds?${params.toString()}`, {}, user);
      if (!ok || !data?.success) throw new Error(data?.message || "Failed to load refund history.");
      return data;
    },
    enabled: Boolean(uid),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });

  const bankAccountsQuery = useQuery({
    queryKey: ["user", "bank-accounts", uid],
    queryFn: async () => {
      const { ok, data } = await authJson(
        `/api/user/bank-accounts?uid=${encodeURIComponent(uid)}`,
        {},
        user
      );
      if (!ok || !data?.success) throw new Error(data?.message || "Failed to load bank accounts.");
      return data.accounts || [];
    },
    enabled: Boolean(uid),
    staleTime: 30000,
  });

  const depositsQuery = useQuery({
    queryKey: ["user", "deposits", "refund-options", uid],
    queryFn: async () => {
      const { ok, data } = await authJson(
        `/api/user/deposit?uid=${encodeURIComponent(uid)}`,
        {},
        user
      );
      if (!ok || !data?.success) throw new Error(data?.message || "Failed to load deposits.");
      return data.deposits || [];
    },
    enabled: Boolean(uid),
    staleTime: 30000,
  });

  // One-deposit claims already pending/approved: used to mark deposits as
  // already requested in the modal (the server still enforces uniqueness).
  const depositClaimsQuery = useQuery({
    queryKey: ["user", "refunds", "deposit-claims", uid],
    queryFn: async () => {
      const { ok, data } = await authJson("/api/user/refunds?type=one_deposit&limit=100", {}, user);
      if (!ok || !data?.success) return [];
      return data.refunds || [];
    },
    enabled: Boolean(uid),
    staleTime: 15000,
  });

  useSSE({
    uid,
    onEvent: (type, data) => {
      if (type !== "notify") return;
      const notification = data?.notification;
      if (
        notification?.refType !== "deposit" ||
        !String(notification.type || "").startsWith("deposit_refund_")
      ) {
        return;
      }

      queryClient.invalidateQueries({ queryKey: ["user", "refunds"] });
      const notificationId = notification?._id ? String(notification._id) : null;
      if (
        !notificationId ||
        notification.read ||
        seenRefundNotificationsRef.current.has(notificationId)
      ) {
        return;
      }
      seenRefundNotificationsRef.current.add(notificationId);
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "info",
        title: notification.title || "Refund status updated",
        text: notification.body || "",
        timer: 6000,
        timerProgressBar: true,
        showConfirmButton: false,
      });
    },
    onReconnect: () => queryClient.invalidateQueries({ queryKey: ["user", "refunds"] }),
  });

  const claimedDepositIds = new Set(
    (depositClaimsQuery.data || [])
      .filter(
        (claim) =>
          claim.type === REFUND_TYPES.ONE_DEPOSIT &&
          claim.depositId &&
          (isPendingStatus(claim.status) || claim.status === "approved")
      )
      .map((claim) => String(claim.depositId))
  );

  // --- Derived state -------------------------------------------------------
  const summary = summaryQuery.data || null;
  const globalAccount = summary?.customerType ? isGlobalClient(summary.customerType) : isGlobal;
  const formatDisplayUsd = (usd) =>
    globalAccount ? `${formatAmount(usdToUsdt(Number(usd || 0), usdtRate))} USDT` : `$${formatMoney(usd)}`;
  const summaryError = summaryQuery.isError
    ? summaryQuery.error?.message || "Failed to load refund summary."
    : "";
  const refunds = listQuery.data?.refunds || [];
  const total = Number(listQuery.data?.total || 0);
  const totalPages = Math.max(1, Number(listQuery.data?.totalPages || 1));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const rangeStart = total === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, total);
  const listError = listQuery.isError
    ? listQuery.error?.message || "Failed to load refund history."
    : "";
  const refreshing = summaryQuery.isFetching || listQuery.isFetching;
  const hasActiveFilters = Boolean(search || typeFilter);

  const counts = {
    all: Number(summary?.total || 0),
    pending: Number(summary?.pending || 0),
    approved: Number(summary?.approved || 0),
    rejected: Number(summary?.rejected || 0),
  };

  // --- Effects -------------------------------------------------------------
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, typeFilter]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  // --- Handlers ------------------------------------------------------------
  const handleRefresh = async () => {
    setNotice("");
    await Promise.allSettled([summaryQuery.refetch(), listQuery.refetch()]);
  };

  const openRequestModal = () => {
    if (!summary) return;
    setNotice("");
    setRequestOpen(true);
  };

  const handleSubmitted = ({ refund, replayed }) => {
    setRequestOpen(false);
    const idPart = refund?.requestId ? ` ${refund.requestId}` : "";
    setNotice(
      replayed
        ? `Refund request${idPart} was already submitted.`
        : `Refund request${idPart} submitted successfully and is pending review.`
    );
    queryClient.invalidateQueries({ queryKey: ["user", "refunds"] });
  };

  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setTypeFilter("");
  };

  const copyText = async (text, label) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: `${label} copied`,
        timer: 1400,
        showConfirmButton: false,
      });
    } catch {
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "error",
        title: `Could not copy ${label}`,
        timer: 1400,
        showConfirmButton: false,
      });
    }
  };

  const openDetails = (refund) => {
    setDetailRefund(refund);
  };

  if (authLoading || currencyPending) {
    return (
      <div className="min-w-0 space-y-5 sm:space-y-6" role="status" aria-label="Loading refunds">
        <div className="animate-pulse space-y-2">
          <div className="h-3 w-20 rounded bg-slate-200" />
          <div className="h-7 w-40 rounded bg-slate-200" />
          <div className="h-4 w-72 max-w-full rounded bg-slate-200" />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl border border-orange-100 bg-white" />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="rounded-2xl border border-orange-100 bg-white p-8 text-center text-sm text-slate-600">
        Please sign in to view your refunds.
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary-700">
            Wallet
          </p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Refunds
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            Request a refund from your wallet balance or an approved deposit, and track every request.
          </p>
          {globalAccount && (
            <p className="mt-1.5 inline-flex flex-wrap items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              Global Client · USDT Account · {conversionLabel}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            aria-label="Refresh refunds"
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-orange-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-orange-300 hover:bg-orange-50 disabled:opacity-60 sm:text-sm"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
          <button
            type="button"
            onClick={openRequestModal}
            disabled={!summary || summaryQuery.isLoading}
            title={!summary ? "Loading your available refund amount…" : undefined}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:from-orange-700 hover:to-rose-700 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
          >
            <Plus size={15} aria-hidden="true" />
            Request a Refund
          </button>
        </div>
      </header>

      {/* Success notice */}
      {notice ? (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span className="flex min-w-0 items-start gap-2">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="break-words">{notice}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice("")}
            aria-label="Dismiss notification"
            className="shrink-0 rounded-lg p-1 text-emerald-600 transition hover:bg-emerald-100"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {summaryError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span className="flex min-w-0 items-center gap-2">
            <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
            <span className="break-words">{summaryError}</span>
          </span>
          <button
            type="button"
            onClick={() => summaryQuery.refetch()}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Summary cards */}
      <section aria-label="Refund summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        <StatCard
          label="Current Wallet Balance"
          icon={Wallet}
          tone="slate"
          loading={summaryQuery.isLoading}
          value={summary ? formatDisplayUsd(summary.walletBalance) : "—"}
          hint={
            summary
              ? globalAccount
                ? `≈ ${formatUsd(summary.walletBalance)} USD · ${conversionLabel}`
                : "Available balance in your wallet"
              : "Available balance in your wallet"
          }
        />
        <StatCard
          label="Available Refund Amount"
          icon={CheckCircle2}
          tone="orange"
          prominent
          loading={summaryQuery.isLoading}
          value={summary ? formatDisplayUsd(summary.availableRefundAmount) : "—"}
          hint={
            summary && globalAccount
              ? `≈ ${formatUsd(summary.availableRefundAmount)} USD · Wallet minus pending claims`
              : "Wallet balance minus pending refund claims"
          }
        />
        <StatCard
          label="Pending Refund Amount"
          icon={Hourglass}
          tone="amber"
          loading={summaryQuery.isLoading}
          value={summary ? formatDisplayUsd(summary.pendingRefundAmount) : "—"}
          hint={
            summary
              ? `${counts.pending} pending request${counts.pending === 1 ? "" : "s"} under review${
                  globalAccount ? ` · ≈ ${formatUsd(summary.pendingRefundAmount)} USD` : ""
                }`
              : "Pending refund claims"
          }
        />
        <StatCard
          label="Approved Refund Amount"
          icon={BadgeCheck}
          tone="emerald"
          loading={summaryQuery.isLoading}
          value={summary ? formatDisplayUsd(summary.approvedAmount) : "—"}
          hint={
            summary
              ? `${counts.approved} approved refund${counts.approved === 1 ? "" : "s"}${
                  globalAccount ? ` · ≈ ${formatUsd(summary.approvedAmount)} USD` : ""
                }`
              : "Approved refunds"
          }
        />
      </section>

      {/* Status tabs */}
      <div
        role="group"
        aria-label="Filter refunds by status"
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-orange-100/80 bg-white p-1.5 shadow-sm sm:gap-2"
      >
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.key;
          const count = counts[tab.key] ?? 0;
          return (
            <button
              key={tab.key}
              type="button"
              aria-pressed={active}
              onClick={() => setStatusFilter(tab.key)}
              className={`flex min-h-[40px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-colors sm:px-4 sm:text-sm ${
                active
                  ? "bg-gradient-to-r from-orange-600 to-rose-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-orange-50/70 hover:text-slate-900"
              }`}
            >
              {tab.label}
              <span
                className={`min-w-[24px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums ${
                  active
                    ? "bg-white/20 text-white"
                    : tab.key === "pending" && count > 0
                      ? "bg-amber-100 text-amber-700"
                      : "bg-slate-100 text-slate-500"
                }`}
              >
                {summaryQuery.isLoading ? "…" : count.toLocaleString()}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <section
        aria-label="Search and filters"
        className="rounded-2xl border border-orange-100/80 bg-white p-3.5 shadow-sm sm:p-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-0 flex-1 sm:min-w-[240px]">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by request ID, reason, bank or account…"
              aria-label="Search refund requests"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="w-full sm:w-auto">
            <label htmlFor="refund-filter-type" className="sr-only">
              Refund type
            </label>
            <select
              id="refund-filter-type"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 sm:w-auto"
            >
              <option value="">All refund types</option>
              <option value={REFUND_TYPES.WALLET_BALANCE}>Wallet Balance</option>
              <option value={REFUND_TYPES.ONE_DEPOSIT}>One Deposit</option>
            </select>
          </div>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-orange-50 hover:text-slate-900"
            >
              <RotateCcw size={13} aria-hidden="true" /> Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {/* Refund history */}
      <section
        aria-label="Refund requests"
        aria-busy={listQuery.isLoading || listQuery.isFetching}
        className="overflow-hidden rounded-2xl border border-orange-100/80 bg-white shadow-sm"
      >
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 sm:text-base">
              {FILTER_HEADINGS[statusFilter] || "Refund requests"}
            </h2>
            <p className="mt-0.5 text-xs tabular-nums text-slate-500">
              {listQuery.isLoading
                ? "Loading…"
                : total > 0
                  ? `Showing ${rangeStart}–${rangeEnd} of ${total.toLocaleString()} request${total === 1 ? "" : "s"}`
                  : "Nothing to show"}
            </p>
          </div>
          {listQuery.isFetching && !listQuery.isLoading ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600">
              <Loader2 size={13} className="animate-spin" aria-hidden="true" /> Updating…
            </span>
          ) : null}
        </header>

        {listQuery.isLoading ? (
          <RefundListSkeleton />
        ) : listQuery.isError && refunds.length === 0 ? (
          <div className="px-5 py-14 text-center" role="alert">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-500">
              <AlertCircle size={22} aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold text-slate-800">We couldn&apos;t load your refunds</p>
            <p className="mt-1 text-xs text-slate-500">{listError}</p>
            <button
              type="button"
              onClick={() => listQuery.refetch()}
              className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
            >
              Try again
            </button>
          </div>
        ) : refunds.length === 0 ? (
          <div className="px-6 py-12 text-center sm:py-14">
            {hasActiveFilters || statusFilter !== "all" ? (
              <>
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <Search size={22} aria-hidden="true" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-800">
                  No refund requests match your filters
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Try a different search term, type, or status.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    clearFilters();
                    setStatusFilter("all");
                  }}
                  className="mt-4 rounded-xl border border-orange-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-orange-300 hover:bg-orange-50"
                >
                  Clear filters
                </button>
              </>
            ) : (
              <>
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-orange-50 text-orange-500">
                  <Inbox size={22} aria-hidden="true" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-800">No refund requests yet</h3>
                <p className="mt-1 text-xs text-slate-500">
                  When you request a refund, it will appear here with its live review status.
                </p>
                <button
                  type="button"
                  onClick={openRequestModal}
                  disabled={!summary}
                  className="mt-4 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:from-orange-700 hover:to-rose-700 disabled:opacity-60"
                >
                  <Plus size={14} aria-hidden="true" /> Request a Refund
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {listError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 border-b border-red-100 bg-red-50/80 px-4 py-2.5 text-xs text-red-700 sm:px-5"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                  <span className="break-words">{listError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => listQuery.refetch()}
                  className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                >
                  Retry
                </button>
              </div>
            ) : null}

            {/* Mobile cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {refunds.map((refund) => {
                const pending = isPendingStatus(refund.status);
                return (
                  <article
                    key={refund._id}
                    onClick={() => openDetails(refund)}
                    className={`cursor-pointer space-y-2.5 p-3.5 transition-colors hover:bg-orange-50/30 ${
                      pending ? "border-l-4 border-l-orange-400 bg-orange-50/30" : "border-l-4 border-l-transparent"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-mono text-xs font-semibold text-slate-800">
                            {refund.requestId || "—"}
                          </p>
                          <TypeBadge type={refund.type} label={refund.typeLabel} />
                        </div>
                        <p className="mt-1 text-[11px] tabular-nums text-slate-400">
                          {formatDate(refund.submittedAt || refund.createdAt) || "—"} ·{" "}
                          {formatTime(refund.submittedAt || refund.createdAt)}
                        </p>
                      </div>
                      <StatusBadge status={refund.status} label={refund.statusLabel} />
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50/80 px-2.5 py-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="block text-[10px] uppercase tracking-wide text-slate-400">Amount</span>
                        <span className="block truncate font-bold tabular-nums text-slate-900">
                          {formatDisplayUsd(refund.amount)}
                        </span>
                        {globalAccount ? (
                          <span className="block truncate text-[10px] tabular-nums text-slate-400">
                            ≈ {formatUsd(refund.amount)} USD
                          </span>
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] uppercase tracking-wide text-slate-400">Refund to</span>
                        <span className="block truncate text-slate-700" title={refundDestinationLabel(refund)}>
                          {refundDestinationLabel(refund)}
                        </span>
                      </div>
                    </div>

                    {refund.reasonLabel || refund.reason ? (
                      <p className="line-clamp-2 break-words text-xs text-slate-600">
                        {refund.reasonLabel || refund.reason}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          openDetails(refund);
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 shadow-sm transition hover:border-orange-300 hover:text-orange-700"
                      >
                        Details <ChevronRight size={13} aria-hidden="true" />
                      </button>
                      {refund.hasProof || refund.proof?.available ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setProofRefund(refund);
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-50"
                        >
                          <Eye size={13} aria-hidden="true" /> Payment Proof
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[960px] border-collapse text-left">
                <caption className="sr-only">Your refund requests and their review status</caption>
                <thead className="border-b border-slate-200 bg-slate-50/90">
                  <tr>
                    {["Request ID", "Submitted", "Type", "Amount", "Refund To", "Reason", "Status", "Action"].map(
                      (heading, index) => (
                        <th
                          key={heading}
                          scope="col"
                          className={`whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 ${
                            index === 3 ? "text-right" : ""
                          } ${index === 7 ? "text-right" : ""}`}
                        >
                          {heading}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {refunds.map((refund) => {
                    const pending = isPendingStatus(refund.status);
                    const destination = refund.destination || refund.bankDetails;
                    return (
                      <tr
                        key={refund._id}
                        onClick={() => openDetails(refund)}
                        className={`cursor-pointer transition-colors ${
                          pending
                            ? "bg-orange-50/30 hover:bg-orange-50/60"
                            : "hover:bg-slate-50/70"
                        }`}
                      >
                        <td
                          className={`whitespace-nowrap border-l-4 px-4 py-3 align-top ${
                            pending ? "border-l-orange-400" : "border-l-transparent"
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            <span className="font-mono text-xs font-semibold text-slate-800">
                              {refund.requestId || "—"}
                            </span>
                            {refund.requestId ? (
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  copyText(refund.requestId, "Request ID");
                                }}
                                aria-label={`Copy request ID ${refund.requestId}`}
                                title="Copy request ID"
                                className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-orange-600"
                              >
                                <Copy size={12} aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 align-top">
                          <div className="text-[13px] font-medium tabular-nums text-slate-700">
                            {formatDate(refund.submittedAt || refund.createdAt) || "—"}
                          </div>
                          <div className="text-[11px] tabular-nums text-slate-400">
                            {formatTime(refund.submittedAt || refund.createdAt)}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 align-top">
                          <TypeBadge type={refund.type} label={refund.typeLabel} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                          <span className="block text-[13px] font-bold tabular-nums text-slate-900">
                            {formatDisplayUsd(refund.amount)}
                          </span>
                          {globalAccount ? (
                            <span className="block text-[10px] tabular-nums text-slate-400">
                              ≈ {formatUsd(refund.amount)} USD
                            </span>
                          ) : null}
                        </td>
                        <td className="max-w-[180px] px-4 py-3 align-top">
                          <div className="truncate text-[13px] font-medium text-slate-700" title={refundDestinationLabel(refund)}>
                            {refundDestinationLabel(refund)}
                          </div>
                          {destination ? (
                            <div
                              className="mt-0.5 truncate text-[11px] text-slate-400"
                              title={destinationSubtitle(destination)}
                            >
                              {destinationSubtitle(destination) || "—"}
                            </div>
                          ) : refund.depositDetails?.transactionRef ? (
                            <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                              {refund.depositDetails.transactionRef}
                            </div>
                          ) : null}
                        </td>
                        <td className="max-w-[200px] px-4 py-3 align-top">
                          <p className="line-clamp-2 break-words text-xs text-slate-600" title={refund.reasonLabel || refund.reason || ""}>
                            {refund.reasonLabel || refund.reason || "—"}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 align-top">
                          <StatusBadge status={refund.status} label={refund.statusLabel} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                          <div className="flex items-center justify-end gap-1.5">
                            {refund.hasProof || refund.proof?.available ? (
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setProofRefund(refund);
                                }}
                                aria-label={`View payment proof for ${refund.requestId || "refund"}`}
                                title="View payment proof"
                                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-700 shadow-sm transition hover:bg-emerald-50"
                              >
                                <Eye size={14} aria-hidden="true" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                openDetails(refund);
                              }}
                              aria-label={`View details for ${refund.requestId || "refund"}`}
                              title="View details"
                              className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-orange-300 hover:text-orange-700"
                            >
                              <ChevronRight size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <Pagination page={safePage} totalPages={totalPages} onPageChange={(next) => setPage(next)} />

      {/* Modals */}
      {requestOpen ? (
        <RequestRefundModal
          user={user}
          summary={summary}
          onClose={() => setRequestOpen(false)}
          onSubmitted={handleSubmitted}
          bankAccountsQuery={bankAccountsQuery}
          depositsQuery={depositsQuery}
          claimedDepositIds={claimedDepositIds}
        />
      ) : null}

      {detailRefund ? (
        <RefundDetailsModal
          initialRefund={detailRefund}
          user={user}
          onClose={() => setDetailRefund(null)}
          onViewProof={(refund) => setProofRefund(refund)}
        />
      ) : null}

      {proofRefund ? (
        <RefundProofModal
          refundId={proofRefund._id}
          requestId={proofRefund.requestId}
          proof={proofRefund.proof}
          endpoint={`/api/user/refunds/${encodeURIComponent(proofRefund._id)}/proof`}
          user={user}
          onClose={() => setProofRefund(null)}
        />
      ) : null}
    </div>
  );
}
