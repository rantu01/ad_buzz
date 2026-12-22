"use client";

/* eslint-disable react-hooks/set-state-in-effect */
// React Query owns server state; the small effects below only debounce the
// search box and keep pagination in range when the result set changes.

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import Swal from "sweetalert2";
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Copy,
  Eye,
  FileImage,
  Hourglass,
  Inbox,
  Info,
  Landmark,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  UploadCloud,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { useAdmin } from "../components/AdminProvider";
import ModalFrame from "@/app/Component/ModalFrame";
import Pagination from "@/app/Component/Pagination";
import RefundProofModal from "@/app/Component/RefundProofModal";
import useSSE from "@/app/Component/Hooks/useSSE";
import { authFetch, authJson } from "@/lib/authFetch";
import { formatDate, formatDateTime, formatTime } from "@/lib/dateFormat";
import { HighlightedName, HighlightedGroupNo } from "@/app/Component/UserIdentity";
import { PERMISSIONS, ROLES, hasPermission } from "@/lib/permissions";
import {
  formatAmount,
  formatConversionLabel,
  formatRate,
  formatUsd,
  getCustomerTypeMeta,
  getDepositDisplayAmounts,
  getUsdtRateFromSettings,
  isGlobalClient,
  usdToUsdt,
} from "@/lib/currency";
import {
  MAX_ADMIN_NOTE_LENGTH,
  MAX_REJECTION_REASON_LENGTH,
  REFUND_STATUS_LABELS,
  REFUND_TYPES,
  REFUND_TYPE_LABELS,
  expandRefundStatusFilter,
  roundMoney,
  toCents,
  validateRefundProof,
} from "@/lib/refundConstants";

const PAGE_SIZE = 20;
const PENDING_STATUSES = new Set(expandRefundStatusFilter("pending") || []);

const STATUS_TABS = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "amount_desc", label: "Amount: high to low" },
  { value: "amount_asc", label: "Amount: low to high" },
];

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-800 ring-amber-300",
  under_review: "bg-sky-100 text-sky-800 ring-sky-300",
  in_review: "bg-sky-100 text-sky-800 ring-sky-300",
  approved: "bg-emerald-100 text-emerald-800 ring-emerald-300",
  rejected: "bg-red-100 text-red-800 ring-red-300",
};

const STATUS_DOTS = {
  pending: "bg-amber-500 animate-pulse",
  under_review: "bg-sky-500",
  in_review: "bg-sky-500",
  approved: "bg-emerald-500",
  rejected: "bg-red-500",
};

const EMPTY_STATS = {
  totalCount: 0,
  totalAmount: 0,
  pendingCount: 0,
  pendingAmount: 0,
  approvedCount: 0,
  approvedAmount: 0,
  rejectedCount: 0,
  rejectedAmount: 0,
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

// "<date>-input-value" -> ISO instants for the server-side range filter,
// computed in the admin's local timezone so "from/to" mean local days.
function toIsoDayStart(value) {
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function toIsoDayEnd(value) {
  const d = new Date(`${value}T23:59:59.999`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function refundDestination(refund) {
  return refund?.destination || refund?.bankDetails || null;
}

function isCryptoDestination(destination) {
  return Boolean(
    destination &&
      (destination.paymentMethodType === "crypto-wallet" ||
        destination.type === "crypto-wallet" ||
        (destination.address && destination.network))
  );
}

function destinationName(refund) {
  const destination = refundDestination(refund);
  if (destination) {
    if (isCryptoDestination(destination)) {
      return (
        destination.bankName ||
        destination.walletName ||
        (destination.network ? `Crypto Wallet (${destination.network})` : "Crypto Wallet")
      );
    }
    return destination.walletName || destination.bankName || destination.accountName || "";
  }
  if (refund?.type === REFUND_TYPES.ONE_DEPOSIT) {
    return refund?.depositDetails?.paymentMethod || "Deposit refund";
  }
  return refund?.paymentMethod || "";
}

function destinationSubtitle(refund) {
  const destination = refundDestination(refund);
  if (destination) {
    if (isCryptoDestination(destination)) {
      return [destination.network, destination.address || destination.accountNumber]
        .filter(Boolean)
        .join(" · ");
    }
    const parts = [];
    const name = destination.walletName || destination.bankName || "";
    if (destination.accountName && destination.accountName !== name) {
      parts.push(destination.accountName);
    }
    const number = destination.walletNo || destination.accountNumber;
    if (number) parts.push(number);
    if (destination.branch) parts.push(destination.branch);
    return parts.join(" · ");
  }
  const deposit = refund?.depositDetails;
  if (deposit) {
    return [deposit.transactionRef, deposit.account].filter(Boolean).join(" · ");
  }
  return "";
}

function refundIsGlobal(refund, client = null) {
  const type = refund?.customerType || client?.customerType;
  if (type) return isGlobalClient(type);
  return refund?.accountCurrency === "USDT" || client?.accountCurrency === "USDT";
}

function getRefundCustomerMeta(refund, client = null) {
  return getCustomerTypeMeta(refund?.customerType || client?.customerType);
}

function formatRefundAmount(usd, globalAccount, usdtRate) {
  const amount = Number(usd || 0);
  if (!globalAccount) return `$${formatMoney(amount)}`;
  return `${formatAmount(usdToUsdt(amount, usdtRate))} USDT`;
}

function refundUsdHint(usd, globalAccount) {
  if (!globalAccount) return "";
  return ` (≈ ${formatUsd(Number(usd || 0))} USD)`;
}

// Live eligibility warnings shown to the admin before approving. The server
// revalidates all of these atomically, so these are advisory only.
function getDepositWarnings(
  refund,
  liveDeposit,
  detailLoaded = true,
  { global = false, usdtRate = 1 } = {}
) {
  if (!refund || refund.type !== REFUND_TYPES.ONE_DEPOSIT || !detailLoaded) return [];
  const warnings = [];
  if (!liveDeposit) {
    warnings.push(
      "The linked deposit record could not be found. Approval will be blocked until this is resolved."
    );
    return warnings;
  }
  if (liveDeposit.status !== "approved") {
    warnings.push(
      `The linked deposit is no longer approved (current status: ${liveDeposit.status || "unknown"}). Approval will be blocked.`
    );
  }
  if (toCents(liveDeposit.refundableAmount) !== toCents(refund.amount)) {
    warnings.push(
      `The deposit's refundable amount is now ${formatRefundAmount(
        liveDeposit.refundableAmount,
        global,
        usdtRate
      )}${refundUsdHint(liveDeposit.refundableAmount, global)} (claimed ${formatRefundAmount(
        refund.amount,
        global,
        usdtRate
      )}${refundUsdHint(refund.amount, global)}). Approval requires the exact amount.`
    );
  }
  return warnings;
}

// ---------------------------------------------------------------------------
// Presentational helpers
// ---------------------------------------------------------------------------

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
          : "bg-sky-50 text-sky-700 ring-sky-200"
      }`}
    >
      {label || REFUND_TYPE_LABELS[type] || type || "Refund"}
    </span>
  );
}

function StatCard({ label, value, hint, icon: Icon, tone = "slate", loading = false, prominent = false }) {
  const tones = {
    slate: { chip: "bg-slate-100 text-slate-600", value: "text-slate-900" },
    amber: { chip: "bg-amber-100 text-amber-600", value: "text-amber-700" },
    emerald: { chip: "bg-emerald-100 text-emerald-600", value: "text-emerald-700" },
    red: { chip: "bg-red-100 text-red-600", value: "text-red-700" },
  };
  const palette = tones[tone] || tones.slate;
  return (
    <article
      className={`min-w-0 rounded-2xl border p-3.5 shadow-sm sm:p-4 ${
        prominent
          ? "border-amber-300 bg-gradient-to-br from-amber-50 via-white to-orange-50 ring-2 ring-amber-200/70"
          : "border-slate-200 bg-white"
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
            <p className={`mt-1.5 text-2xl font-bold tabular-nums tracking-tight ${palette.value}`}>
              {value}
            </p>
          )}
        </div>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${palette.chip}`}
          aria-hidden="true"
        >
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
    <p id={id} role="alert" className="mt-1 flex items-start gap-1 text-xs font-medium text-red-600">
      <AlertCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

const inputClass = (hasError) =>
  `min-h-[42px] w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/15 ${
    hasError ? "border-red-300" : "border-slate-200 hover:border-slate-300"
  }`;

// ---------------------------------------------------------------------------
// Refund detail modal (admin)
// ---------------------------------------------------------------------------

function RefundDetailModal({
  initialRefund,
  user,
  canApprove,
  canReject,
  onClose,
  onViewProof,
  onApprove,
  onReject,
  onCopy,
}) {
  const detailQuery = useQuery({
    queryKey: ["admin", "refund-verifications", "detail", initialRefund._id],
    queryFn: async () => {
      const { ok, data, status } = await authJson(
        `/api/admin/refunds/${encodeURIComponent(initialRefund._id)}`,
        {},
        user
      );
      if (!ok || !data?.success) {
        const error = new Error(data?.message || "Failed to load refund request.");
        error.status = status;
        throw error;
      }
      return data;
    },
    enabled: Boolean(user),
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const detail = detailQuery.data || null;
  const settings = useSettings();
  const usdtRate = getUsdtRateFromSettings(settings);
  const refund = detail?.refund || initialRefund;
  const client = detail?.client || null;
  const liveDeposit = detail?.liveDeposit || null;
  const detailLoaded = Boolean(detail);

  const pending = isPendingStatus(refund.status);
  const approved = refund.status === "approved";
  const rejected = refund.status === "rejected";
  const destination = refundDestination(refund);
  const destinationIsCrypto = isCryptoDestination(destination);
  const deposit = refund.depositDetails;
  const proof = refund.proof;
  const hasProof = Boolean(refund.hasProof || proof?.available);
  const globalAccount = refundIsGlobal(refund, client);
  const customerMeta = getRefundCustomerMeta(refund, client);
  const accountCurrency = client?.accountCurrency || refund.accountCurrency || customerMeta.currency;
  const formatClaimAmount = (usd) => formatRefundAmount(usd, globalAccount, usdtRate);
  const usdHint = (usd) => refundUsdHint(usd, globalAccount);
  const depositDisplay = deposit ? getDepositDisplayAmounts(deposit, usdtRate) : null;
  const depositRate = depositDisplay?.usdtRate || usdtRate;
  const depositGlobal = Boolean(depositDisplay?.isGlobal);
  const liveDepositDisplay = liveDeposit ? getDepositDisplayAmounts(liveDeposit, usdtRate) : null;
  const liveDepositGlobal = Boolean(liveDepositDisplay?.isGlobal);
  const liveDepositRate = liveDepositDisplay?.usdtRate || usdtRate;
  const depositWarnings = getDepositWarnings(refund, liveDeposit, detailLoaded, {
    global: globalAccount,
    usdtRate,
  });
  const clientBalance = client
    ? roundMoney(client.walletBalance ?? 0)
    : detailLoaded
      ? null
      : refund.currentWalletBalance != null
        ? roundMoney(refund.currentWalletBalance)
        : null;
  const lowBalance =
    pending && detailLoaded && client && toCents(client.walletBalance) < toCents(refund.amount);
  const detailError = detailQuery.isError
    ? detailQuery.error?.message || "Failed to load live refund details."
    : "";

  return (
    <ModalFrame onClose={onClose} labelledBy="admin-refund-detail-title" className="max-w-3xl">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            Refund Verification
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <h2
              id="admin-refund-detail-title"
              className="truncate text-base font-semibold text-slate-900"
            >
              {refund.requestId || "Refund details"}
            </h2>
            {refund.requestId ? (
              <button
                type="button"
                onClick={() => onCopy?.(refund.requestId, "Request ID")}
                aria-label={`Copy request ID ${refund.requestId}`}
                title="Copy request ID"
                className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <Copy size={12} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Submitted {formatDateTime(refund.submittedAt || refund.createdAt) || "—"}</span>
            {detailQuery.isFetching ? (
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

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-slate-50/40 px-5 py-4">
        {detailError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
          >
            <span className="flex min-w-0 items-center gap-2">
              <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
              <span className="break-words">{detailError}</span>
            </span>
            <button
              type="button"
              onClick={() => detailQuery.refetch()}
              className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        ) : null}

        {pending ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
            <Hourglass size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Awaiting decision.</span> Approving this request
              deducts {formatClaimAmount(refund.amount)}
              {usdHint(refund.amount)} from the client&apos;s wallet balance. Rejecting
              it makes no deduction and releases the held {formatClaimAmount(refund.amount)}
              {usdHint(refund.amount)}.
            </p>
          </div>
        ) : approved ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-900">
            <BadgeCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Refund approved.</span> {formatClaimAmount(refund.amount)}
              {usdHint(refund.amount)} was deducted from the client&apos;s wallet balance
              {refund.approvedAt ? ` on ${formatDateTime(refund.approvedAt)}` : ""}
              {refund.approverName || refund.approverEmail
                ? ` by ${[refund.approverName, refund.approverEmail].filter(Boolean).join(" · ")}`
                : ""}
              .
            </p>
          </div>
        ) : rejected ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-900">
            <XCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Refund rejected.</span> No wallet deduction was made
              and the held {formatClaimAmount(refund.amount)}{usdHint(refund.amount)} was released
              back to the client&apos;s available refund amount
              {refund.rejectedAt ? ` on ${formatDateTime(refund.rejectedAt)}` : ""}.
            </p>
          </div>
        ) : null}

        {/* Claim summary */}
        <section aria-label="Refund request summary" className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Refund amount
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
                {formatClaimAmount(refund.amount)}
              </p>
              {globalAccount ? (
                <p className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                  ≈ {formatUsd(refund.amount)} USD · {formatConversionLabel(usdtRate)}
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
            <DetailField label="Payment method">{refund.paymentMethod}</DetailField>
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
                {refund.approverRole ? ` (${refund.approverRole})` : ""}
              </DetailField>
            ) : null}
          </dl>
        </section>

        {rejected && refund.rejectionReason ? (
          <section aria-label="Rejection reason" className="rounded-xl border border-red-200 bg-red-50/70 p-3.5">
            <h3 className="text-[10px] font-semibold uppercase tracking-wide text-red-600">
              Reason for rejection
            </h3>
            <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-red-900">
              {refund.rejectionReason}
            </p>
          </section>
        ) : null}

        {refund.adminNote ? (
          <section aria-label="Admin note" className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
            <h3 className="text-[10px] font-semibold uppercase tracking-wide text-sky-700">
              Admin note
            </h3>
            <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-slate-700">
              {refund.adminNote}
            </p>
          </section>
        ) : null}

        {/* Client account (live) */}
        <section aria-label="Client account" className="rounded-xl border border-slate-200 bg-white p-3.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Wallet size={14} className="text-slate-400" aria-hidden="true" />
            Client account
          </h3>

          {client ? (
            <>
              <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                <DetailField label="User Name"><HighlightedName name={client.displayName || refund.clientName} className="text-xs leading-5" /></DetailField>
                <DetailField label="Email">{client.email || refund.clientEmail}</DetailField>
                <DetailField label="Customer type">
                  {customerMeta.label}{" "}
                  <span className="text-slate-400">· {customerMeta.plan}</span>
                </DetailField>
                <DetailField label="Account currency">{accountCurrency}</DetailField>
                <DetailField label="Custom ID">{client.customId || refund.clientCustomId}</DetailField>
                <DetailField label="UID" mono>
                  <span className="inline-flex items-center gap-1">
                    {client.uid}
                    <button
                      type="button"
                      onClick={() => onCopy?.(client.uid, "Client UID")}
                      aria-label={`Copy client UID ${client.uid}`}
                      title="Copy client UID"
                      className="rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Copy size={11} aria-hidden="true" />
                    </button>
                  </span>
                </DetailField>
                <DetailField label="Account status">
                  {client.accountStatus ? (
                    <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-700">
                      {client.accountStatus}
                    </span>
                  ) : null}
                </DetailField>
              </dl>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Wallet balance
                  </span>
                  <span className="mt-0.5 block text-sm font-bold tabular-nums text-slate-900">
                    {formatRefundAmount(clientBalance, globalAccount, usdtRate)}
                  </span>
                  {globalAccount ? (
                    <span className="block text-[10px] tabular-nums text-slate-400">
                      ≈ {formatUsd(clientBalance)} USD
                    </span>
                  ) : null}
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-amber-600">
                    Pending claims
                  </span>
                  <span className="mt-0.5 block text-sm font-bold tabular-nums text-amber-800">
                    {formatRefundAmount(client.pendingRefundAmount, globalAccount, usdtRate)}
                  </span>
                  {globalAccount ? (
                    <span className="block text-[10px] tabular-nums text-amber-700/70">
                      ≈ {formatUsd(client.pendingRefundAmount)} USD
                    </span>
                  ) : null}
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-emerald-600">
                    Available refund amount
                  </span>
                  <span className="mt-0.5 block text-sm font-bold tabular-nums text-emerald-800">
                    {formatRefundAmount(client.availableRefundAmount, globalAccount, usdtRate)}
                  </span>
                  {globalAccount ? (
                    <span className="block text-[10px] tabular-nums text-emerald-700/70">
                      ≈ {formatUsd(client.availableRefundAmount)} USD
                    </span>
                  ) : null}
                </div>
              </div>

              <p className="mt-2 text-[11px] text-slate-500 tabular-nums">
                {client.pendingCount} pending · {client.approvedCount} approved ·{" "}
                {client.rejectedCount} rejected
              </p>

              {lowBalance ? (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <p>
                    <span className="font-semibold">Insufficient wallet balance.</span> The client
                    currently has {formatRefundAmount(client.walletBalance, globalAccount, usdtRate)}
                    {usdHint(client.walletBalance)}, which is less than this refund amount of{" "}
                    {formatRefundAmount(refund.amount, globalAccount, usdtRate)}
                    {usdHint(refund.amount)}. Approval will be blocked until the balance is topped
                    up.
                  </p>
                </div>
              ) : null}
            </>
          ) : detailLoaded ? (
            <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>
                <span className="font-semibold">Client account not found.</span> No user profile
                matches UID <span className="font-mono">{refund.uid || "—"}</span>. The request
                cannot be approved until the account exists again.
              </p>
            </div>
          ) : (
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-hidden="true">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="h-12 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
          )}
        </section>

        {/* Destination */}
        {destination ? (
          <section aria-label="Refund destination" className="rounded-xl border border-slate-200 bg-white p-3.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Landmark size={14} className="text-slate-400" aria-hidden="true" />
              Refund destination
            </h3>
            <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
              {destinationIsCrypto ? (
                <>
                  <DetailField label="Account type">Crypto Wallet</DetailField>
                  <DetailField label="Network">{destination.network}</DetailField>
                  <DetailField label="Currency">
                    {destination.currency || "USDT"}
                  </DetailField>
                  <DetailField label="Wallet address" mono>
                    {destination.address || destination.accountNumber}
                  </DetailField>
                  <DetailField label="Reference">{destination.referenceId}</DetailField>
                  {destination.paymentInstructions ? (
                    <DetailField label="Payment instructions">
                      {destination.paymentInstructions}
                    </DetailField>
                  ) : null}
                </>
              ) : (
                <>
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
                </>
              )}
            </dl>
          </section>
        ) : null}

        {/* Deposit snapshot + live status */}
        {deposit || refund.type === REFUND_TYPES.ONE_DEPOSIT ? (
          <section aria-label="Deposit details" className="rounded-xl border border-slate-200 bg-white p-3.5">
            <h3 className="text-xs font-semibold text-slate-800">Deposit details</h3>
            {deposit ? (
              <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                <DetailField label="Transaction ID" mono>
                  {deposit.transactionRef}
                </DetailField>
                <DetailField label="Payment method">{deposit.paymentMethod}</DetailField>
                <DetailField label={depositGlobal ? "Wallet address" : "Account"}>
                  {deposit.account}
                </DetailField>
                <DetailField label={depositGlobal ? "Deposit amount (USDT)" : "Deposit amount"}>
                  {depositGlobal
                    ? `${formatAmount(depositDisplay.amountUSDT)} USDT (≈ ${formatUsd(depositDisplay.usdAmount)} USD)`
                    : `$${formatMoney(deposit.amount)}`}
                </DetailField>
                <DetailField label="Credited (USD)">
                  {deposit.creditedUSD != null ? `$${formatMoney(deposit.creditedUSD)}` : "—"}
                </DetailField>
                <DetailField label="Refundable amount">
                  {deposit.refundableAmount != null
                    ? depositGlobal
                      ? `${formatAmount(usdToUsdt(deposit.refundableAmount, depositRate))} USDT (≈ ${formatUsd(deposit.refundableAmount)} USD)`
                      : `$${formatMoney(deposit.refundableAmount)}`
                    : "—"}
                </DetailField>
                {depositGlobal && deposit.network ? (
                  <DetailField label="Network">{deposit.network}</DetailField>
                ) : null}
                {depositGlobal ? (
                  <DetailField label="Conversion rate">
                    1 USDT = {formatRate(depositRate)} USD
                  </DetailField>
                ) : null}
                <DetailField label="Deposit status">{deposit.status}</DetailField>
                <DetailField label="Approved at">{formatDateTime(deposit.approvedAt)}</DetailField>
              </dl>
            ) : (
              <p className="mt-2 text-xs text-slate-500">No deposit snapshot was stored on this claim.</p>
            )}

            {detailLoaded ? (
              <div className="mt-3 border-t border-slate-100 pt-3">
                {depositWarnings.length > 0 ? (
                  <ul className="space-y-1.5">
                    {depositWarnings.map((warning) => (
                      <li
                        key={warning}
                        className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                      >
                        <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                        <span>{warning}</span>
                      </li>
                    ))}
                  </ul>
                ) : liveDeposit ? (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 size={13} aria-hidden="true" /> Live deposit verified
                    </span>
                    <span className="tabular-nums">
                      Status: {liveDeposit.status} · Refundable:{" "}
                      {liveDepositGlobal
                        ? `${formatAmount(usdToUsdt(liveDeposit.refundableAmount, liveDepositRate))} USDT (≈ ${formatUsd(liveDeposit.refundableAmount)} USD)`
                        : `$${formatMoney(liveDeposit.refundableAmount)}`}
                    </span>
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Payment proof */}
        <section
          aria-label="Payment proof"
          className={`rounded-xl border p-3.5 ${
            hasProof ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-white"
          }`}
        >
          {hasProof ? (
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
          ) : (
            <p className="flex items-center gap-2 text-xs text-slate-500">
              <FileImage size={14} className="shrink-0 text-slate-400" aria-hidden="true" />
              {pending
                ? "No payment proof yet. A proof image must be uploaded when approving this request."
                : "No payment proof is attached to this request."}
            </p>
          )}
        </section>
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Close
        </button>
        {pending && canReject ? (
          <button
            type="button"
            onClick={() => onReject(refund)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50"
          >
            <XCircle size={15} aria-hidden="true" />
            Reject
          </button>
        ) : null}
        {pending && canApprove ? (
          <button
            type="button"
            onClick={() => onApprove(refund)}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            Approve Refund
          </button>
        ) : null}
      </footer>
    </ModalFrame>
  );
}

// ---------------------------------------------------------------------------
// Approve refund modal (mandatory payment proof upload)
// ---------------------------------------------------------------------------

function ApproveRefundModal({ initialRefund, user, onClose, onApproved }) {
  const queryClient = useQueryClient();
  const settings = useSettings();
  const usdtRate = getUsdtRateFromSettings(settings);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [proofMeta, setProofMeta] = useState(null);
  const [proofError, setProofError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submitLockRef = useRef(false);
  const previewUrlRef = useRef("");
  const fileInputRef = useRef(null);

  useEffect(
    () => () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = "";
      }
    },
    []
  );

  const detailQuery = useQuery({
    queryKey: ["admin", "refund-verifications", "detail", initialRefund._id],
    queryFn: async () => {
      const { ok, data, status } = await authJson(
        `/api/admin/refunds/${encodeURIComponent(initialRefund._id)}`,
        {},
        user
      );
      if (!ok || !data?.success) {
        const error = new Error(data?.message || "Failed to load refund request.");
        error.status = status;
        throw error;
      }
      return data;
    },
    enabled: Boolean(user),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const detail = detailQuery.data || null;
  const refund = detail?.refund || initialRefund;
  const client = detail?.client || null;
  const liveDeposit = detail?.liveDeposit || null;
  const detailLoaded = Boolean(detail);
  const detailError = detailQuery.isError
    ? detailQuery.error?.message || "Failed to load live refund details."
    : "";

  const globalAccount = refundIsGlobal(refund, client);
  const customerMeta = getRefundCustomerMeta(refund, client);
  const accountCurrency = client?.accountCurrency || refund.accountCurrency || customerMeta.currency;
  const formatClaimAmount = (usd) => formatRefundAmount(usd, globalAccount, usdtRate);
  const usdHint = (usd) => refundUsdHint(usd, globalAccount);
  const depositWarnings = getDepositWarnings(refund, liveDeposit, detailLoaded, {
    global: globalAccount,
    usdtRate,
  });
  const clientBalance = client ? roundMoney(client.walletBalance ?? 0) : null;
  const balanceAfter =
    clientBalance != null ? roundMoney(clientBalance - Number(refund.amount || 0)) : null;
  const insufficientBalance =
    detailLoaded && client && toCents(client.walletBalance) < toCents(refund.amount);

  const revokePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = "";
    }
  };

  const applyFile = async (file) => {
    if (submitting) return;
    setFormError("");
    if (!file) return;

    const sizeCheck = Number(file.size || 0);
    if (sizeCheck > 10 * 1024 * 1024) {
      revokePreview();
      setSelectedFile(null);
      setPreviewUrl("");
      setProofMeta(null);
      setProofError("Payment proof image must be 10 MB or smaller.");
      return;
    }

    if (typeof file.arrayBuffer !== "function") {
      revokePreview();
      setSelectedFile(null);
      setPreviewUrl("");
      setProofMeta(null);
      setProofError("Could not read the selected file. Please try again.");
      return;
    }

    try {
      const buffer = new Uint8Array(await file.arrayBuffer());
      const check = validateRefundProof({ name: file.name, type: file.type, buffer });
      if (!check.ok) {
        revokePreview();
        setSelectedFile(null);
        setPreviewUrl("");
        setProofMeta(null);
        setProofError(check.message);
        return;
      }
      revokePreview();
      const url = URL.createObjectURL(file);
      previewUrlRef.current = url;
      setSelectedFile(file);
      setPreviewUrl(url);
      setProofMeta(check);
      setProofError("");
    } catch {
      revokePreview();
      setSelectedFile(null);
      setPreviewUrl("");
      setProofMeta(null);
      setProofError("Could not read the selected file. Please try again.");
    }
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    if (file) applyFile(file);
  };

  const handleRemoveFile = () => {
    if (submitting) return;
    revokePreview();
    setSelectedFile(null);
    setPreviewUrl("");
    setProofMeta(null);
    setProofError("");
    setFormError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragOver(false);
    if (submitting) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) applyFile(file);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitLockRef.current || submitting) return;
    if (!detail) {
      setFormError(
        detailQuery.isLoading
          ? "Refund details are still loading. Please wait a moment and try again."
          : "Live refund details could not be loaded. Retry before approving."
      );
      return;
    }

    let hasError = false;
    if (!selectedFile || !proofMeta) {
      setProofError("Upload a payment proof image before approving this refund.");
      hasError = true;
    }
    const trimmedNote = note.trim();
    if (trimmedNote.length > MAX_ADMIN_NOTE_LENGTH) {
      setNoteError(`Admin note must be ${MAX_ADMIN_NOTE_LENGTH} characters or fewer.`);
      hasError = true;
    }
    if (hasError) {
      setFormError("Please fix the highlighted fields before approving this refund.");
      window.setTimeout(() => document.getElementById("approve-proof-input")?.focus(), 50);
      return;
    }

    submitLockRef.current = true;
    const amountLabel = formatClaimAmount(refund.amount);
    const amountUsdHint = usdHint(refund.amount);
    const clientName =
      client?.displayName || client?.email || refund.clientName || refund.clientEmail || "the client";

    const confirmed = await Swal.fire({
      icon: "warning",
      title: "Approve this refund?",
      text: `Refund ${refund.requestId || ""} of ${amountLabel}${amountUsdHint} for ${clientName} will be approved. ${amountLabel}${amountUsdHint} will be deducted from the client's wallet balance immediately. This action cannot be undone.`,
      showCancelButton: true,
      confirmButtonText: "Approve & Deduct",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#059669",
      reverseButtons: true,
      focusCancel: true,
    });
    if (!confirmed.isConfirmed) {
      submitLockRef.current = false;
      return;
    }

    setSubmitting(true);
    setFormError("");

    try {
      const formData = new FormData();
      formData.append("proof", selectedFile, selectedFile.name);
      if (trimmedNote) formData.append("adminNote", trimmedNote);

      const res = await authFetch(
        `/api/admin/refunds/${encodeURIComponent(refund._id)}/approve`,
        { method: "POST", body: formData },
        user
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        const error = new Error(data?.message || "Failed to approve the refund request.");
        error.status = res.status;
        error.code = data?.code;
        throw error;
      }

      // Parent closes this modal, refreshes the queue and shows the inline notice.
      onApproved(data);

      await Swal.fire({
        icon: "success",
        title: "Refund approved",
        text: `${
          refund.requestId ? `Refund ${refund.requestId} was approved.` : "The refund was approved."
        } ${amountLabel}${amountUsdHint} was deducted from the client's wallet.${
          data.walletBalanceAfter != null
            ? ` New wallet balance: ${formatRefundAmount(data.walletBalanceAfter, globalAccount, usdtRate)}${usdHint(data.walletBalanceAfter)}.`
            : ""
        }`,
        confirmButtonColor: "#059669",
      });
    } catch (error) {
      submitLockRef.current = false;
      setSubmitting(false);
      setFormError(error?.message || "Failed to approve the refund request. Please try again.");
      queryClient.invalidateQueries({ queryKey: ["admin", "refund-verifications"] });
      detailQuery.refetch();
    }
  };

  const requestClose = () => {
    if (submitting) return;
    onClose();
  };

  return (
    <ModalFrame
      onClose={requestClose}
      closeDisabled={submitting}
      labelledBy="approve-refund-title"
      className="max-w-2xl"
      initialFocusSelector="#approve-proof-input"
    >
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-700">
            Approve Refund
          </p>
          <h2 id="approve-refund-title" className="mt-0.5 truncate text-lg font-bold text-slate-900">
            {refund.requestId ? `Approve ${refund.requestId}` : "Approve refund request"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Upload the payment proof to approve. The wallet deduction happens atomically.
          </p>
        </div>
        <button
          type="button"
          onClick={requestClose}
          disabled={submitting}
          aria-label="Close approve refund dialog"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 disabled:opacity-50"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>

      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {detailError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              <span className="flex min-w-0 items-center gap-2">
                <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                <span className="break-words">{detailError}</span>
              </span>
              <button
                type="button"
                onClick={() => detailQuery.refetch()}
                className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-100"
              >
                Retry
              </button>
            </div>
          ) : null}

          {/* Claim summary */}
          <section aria-label="Claim summary" className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {client?.displayName || refund.clientName || "Client"}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {client?.email || refund.clientEmail || "—"}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  {customerMeta.label} · {customerMeta.plan} · {accountCurrency}
                </p>
              </div>
              <TypeBadge type={refund.type} label={refund.typeLabel} />
            </div>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-slate-200/70 pt-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Amount to deduct
                </p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
                  {formatClaimAmount(refund.amount)}
                </p>
                {globalAccount ? (
                  <p className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                    ≈ {formatUsd(refund.amount)} USD · {formatConversionLabel(usdtRate)}
                  </p>
                ) : null}
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] sm:grid-cols-2">
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Request ID
                  </dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-700">
                    {refund.requestId || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Submitted
                  </dt>
                  <dd className="mt-0.5 tabular-nums text-slate-700">
                    {formatDateTime(refund.submittedAt || refund.createdAt) || "—"}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Reason
                  </dt>
                  <dd className="mt-0.5 break-words text-slate-700">
                    {refund.reasonLabel || refund.reason || "—"}
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          {/* Wallet impact */}
          <section aria-label="Wallet impact" className="rounded-xl border border-slate-200 bg-white p-3.5">
            <h3 className="text-xs font-semibold text-slate-800">Wallet impact after approval</h3>
            {detailLoaded && client ? (
              <>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Current wallet
                    </span>
                    <span className="mt-0.5 block text-sm font-bold tabular-nums text-slate-900">
                      {formatRefundAmount(client.walletBalance, globalAccount, usdtRate)}
                    </span>
                    {globalAccount ? (
                      <span className="block text-[10px] tabular-nums text-slate-400">
                        ≈ {formatUsd(client.walletBalance)} USD
                      </span>
                    ) : null}
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Deduction
                    </span>
                    <span className="mt-0.5 block text-sm font-bold tabular-nums text-red-600">
                      −{formatRefundAmount(refund.amount, globalAccount, usdtRate)}
                    </span>
                    {globalAccount ? (
                      <span className="block text-[10px] tabular-nums text-red-500/70">
                        ≈ {formatUsd(refund.amount)} USD
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={`rounded-lg border px-3 py-2 ${
                      insufficientBalance
                        ? "border-red-200 bg-red-50"
                        : "border-emerald-200 bg-emerald-50/70"
                    }`}
                  >
                    <span
                      className={`block text-[10px] font-semibold uppercase tracking-wide ${
                        insufficientBalance ? "text-red-600" : "text-emerald-600"
                      }`}
                    >
                      Wallet after approval
                    </span>
                    <span
                      className={`mt-0.5 block text-sm font-bold tabular-nums ${
                        insufficientBalance ? "text-red-700" : "text-emerald-800"
                      }`}
                    >
                      {formatRefundAmount(balanceAfter, globalAccount, usdtRate)}
                    </span>
                    {globalAccount ? (
                      <span
                        className={`block text-[10px] tabular-nums ${
                          insufficientBalance ? "text-red-500/70" : "text-emerald-600/70"
                        }`}
                      >
                        ≈ {formatUsd(balanceAfter)} USD
                      </span>
                    ) : null}
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  Client currently has {formatClaimAmount(client.pendingRefundAmount)}
                  {usdHint(client.pendingRefundAmount)} in pending claims and{" "}
                  {formatClaimAmount(client.availableRefundAmount)}
                  {usdHint(client.availableRefundAmount)} available for new refund requests.
                </p>
                {insufficientBalance ? (
                  <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <p>
                      <span className="font-semibold">Insufficient wallet balance.</span> The client
                      currently has {formatRefundAmount(client.walletBalance, globalAccount, usdtRate)}
                      {usdHint(client.walletBalance)}, which is less than the refund amount of{" "}
                      {formatClaimAmount(refund.amount)}
                      {usdHint(refund.amount)}. The server will reject this approval until the
                      balance is topped up.
                    </p>
                  </div>
                ) : null}
              </>
            ) : detailQuery.isLoading ? (
              <div className="mt-2.5 grid grid-cols-3 gap-2" aria-hidden="true">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="h-12 animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                Live wallet balance could not be loaded. The server will revalidate the balance
                before approving.
              </p>
            )}
          </section>

          {depositWarnings.length > 0 ? (
            <ul className="space-y-1.5" aria-label="Eligibility warnings">
              {depositWarnings.map((warning) => (
                <li
                  key={warning}
                  className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
                >
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{warning}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {/* Mandatory payment proof upload */}
          <fieldset className="min-w-0">
            <legend className="text-xs font-semibold text-slate-800">
              Payment proof <span className="text-red-600">*</span>
            </legend>
            <p id="approve-proof-hint" className="mt-0.5 text-[11px] text-slate-500">
              Required before approval. JPG, PNG, WEBP or GIF image, up to 10 MB.
            </p>

            <div
              className="mt-2"
              onDragOver={(event) => {
                event.preventDefault();
                if (!submitting) setDragOver(true);
              }}
              onDragLeave={(event) => {
                if (event.currentTarget.contains(event.relatedTarget)) return;
                setDragOver(false);
              }}
              onDrop={handleDrop}
            >
              <input
                ref={fileInputRef}
                id="approve-proof-input"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFileChange}
                disabled={submitting}
                aria-invalid={proofError ? "true" : undefined}
                aria-describedby={`approve-proof-hint${proofError ? " approve-proof-error" : ""}`}
                className="peer sr-only"
              />
              <label
                htmlFor="approve-proof-input"
                className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-5 text-center transition peer-focus-visible:ring-2 peer-focus-visible:ring-slate-700 peer-focus-visible:ring-offset-2 ${
                  dragOver
                    ? "border-emerald-400 bg-emerald-50"
                    : proofError
                      ? "border-red-300 bg-red-50/40 hover:border-red-400"
                      : "border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50"
                } ${submitting ? "cursor-not-allowed opacity-60" : ""}`}
              >
                <UploadCloud size={22} className="text-slate-500" aria-hidden="true" />
                <span className="text-sm font-semibold text-slate-700">
                  {selectedFile ? "Choose a different image" : "Click to upload payment proof"}
                </span>
                <span className="text-[11px] text-slate-500">or drag and drop the image here</span>
              </label>
            </div>

            <FieldError id="approve-proof-error" message={proofError} />

            {selectedFile && previewUrl ? (
              <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileImage size={15} className="shrink-0 text-emerald-600" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-800">
                        {proofMeta?.name || selectedFile.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {proofMeta?.type || selectedFile.type}
                        {selectedFile.size ? ` · ${formatBytes(selectedFile.size)}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={submitting}
                      className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveFile}
                      disabled={submitting}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                    >
                      <X size={12} aria-hidden="true" /> Remove
                    </button>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-center rounded-lg border border-slate-100 bg-slate-50 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Selected payment proof preview"
                    className="max-h-56 w-auto max-w-full rounded-md object-contain"
                  />
                </div>
              </div>
            ) : null}
          </fieldset>

          {/* Optional admin note */}
          <div>
            <label htmlFor="approve-admin-note" className="block text-xs font-semibold text-slate-800">
              Admin note <span className="font-normal text-slate-400">(optional, visible to client)</span>
            </label>
            <textarea
              id="approve-admin-note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                if (noteError) setNoteError("");
                setFormError("");
              }}
              rows={3}
              maxLength={MAX_ADMIN_NOTE_LENGTH}
              disabled={submitting}
              aria-invalid={noteError ? "true" : undefined}
              aria-describedby={`approve-note-hint${noteError ? " approve-note-error" : ""}`}
              placeholder="e.g. Payment sent to your bank account. Transaction reference: ..."
              className={`${inputClass(Boolean(noteError))} resize-y`}
            />
            <div className="mt-1 flex items-start justify-between gap-2">
              <FieldError id="approve-note-error" message={noteError} />
              <p id="approve-note-hint" className="ml-auto shrink-0 text-[11px] tabular-nums text-slate-400">
                {note.length}/{MAX_ADMIN_NOTE_LENGTH}
              </p>
            </div>
          </div>

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="break-words">{formError}</span>
            </div>
          ) : null}
        </div>

        <footer className="flex flex-col-reverse gap-2 border-t border-slate-100 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={requestClose}
            disabled={submitting}
            className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !detailLoaded}
            title={!detailLoaded ? "Loading live claim details…" : undefined}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                Approving…
              </>
            ) : (
              <>
                <CheckCircle2 size={15} aria-hidden="true" />
                Approve &amp; Deduct {formatClaimAmount(refund.amount)}
              </>
            )}
          </button>
        </footer>
      </form>
    </ModalFrame>
  );
}

// ---------------------------------------------------------------------------
// Reject refund modal
// ---------------------------------------------------------------------------

function RejectRefundModal({ initialRefund, user, onClose, onRejected }) {
  const queryClient = useQueryClient();
  const settings = useSettings();
  const usdtRate = getUsdtRateFromSettings(settings);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [noteError, setNoteError] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const refund = initialRefund;
  const clientName = refund.clientName || refund.clientEmail || "Client";
  const globalAccount = refundIsGlobal(refund, null);
  const customerMeta = getRefundCustomerMeta(refund, null);
  const formatClaimAmount = (usd) => formatRefundAmount(usd, globalAccount, usdtRate);
  const usdHint = (usd) => refundUsdHint(usd, globalAccount);

  const requestClose = () => {
    if (submitting) return;
    onClose();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitLockRef.current || submitting) return;

    const trimmedReason = reason.trim();
    const trimmedNote = note.trim();
    let hasError = false;

    if (!trimmedReason) {
      setReasonError("Please provide a reason for rejecting this refund request.");
      hasError = true;
    } else if (trimmedReason.length > MAX_REJECTION_REASON_LENGTH) {
      setReasonError(
        `Rejection reason must be ${MAX_REJECTION_REASON_LENGTH} characters or fewer.`
      );
      hasError = true;
    }
    if (trimmedNote.length > MAX_ADMIN_NOTE_LENGTH) {
      setNoteError(`Admin note must be ${MAX_ADMIN_NOTE_LENGTH} characters or fewer.`);
      hasError = true;
    }
    if (hasError) {
      setFormError("Please fix the highlighted fields before rejecting this refund.");
      window.setTimeout(() => document.getElementById("reject-reason-input")?.focus(), 50);
      return;
    }

    submitLockRef.current = true;
    const amountLabel = formatClaimAmount(refund.amount);
    const amountUsdHint = usdHint(refund.amount);
    const confirmed = await Swal.fire({
      icon: "warning",
      title: "Reject this refund request?",
      text: `Refund ${refund.requestId || ""} of ${amountLabel}${amountUsdHint} for ${clientName} will be rejected. No money will be deducted from the client's wallet, and the held ${amountLabel}${amountUsdHint} will be released for future refund requests.`,
      showCancelButton: true,
      confirmButtonText: "Reject Request",
      cancelButtonText: "Keep Pending",
      confirmButtonColor: "#dc2626",
      reverseButtons: true,
      focusCancel: true,
    });
    if (!confirmed.isConfirmed) {
      submitLockRef.current = false;
      return;
    }

    setSubmitting(true);
    setFormError("");

    try {
      const res = await authFetch(
        `/api/admin/refunds/${encodeURIComponent(refund._id)}/reject`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rejectionReason: trimmedReason,
            adminNote: trimmedNote,
          }),
        },
        user
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        const error = new Error(data?.message || "Failed to reject the refund request.");
        error.status = res.status;
        error.code = data?.code;
        throw error;
      }

      onRejected(data);

      await Swal.fire({
        icon: "success",
        title: "Refund rejected",
        text: `${
          refund.requestId ? `Refund ${refund.requestId} was rejected.` : "The refund was rejected."
        } No wallet balance was deducted and the held ${amountLabel}${amountUsdHint} was released.`,
        confirmButtonColor: "#dc2626",
      });
    } catch (error) {
      submitLockRef.current = false;
      setSubmitting(false);
      setFormError(error?.message || "Failed to reject the refund request. Please try again.");
      queryClient.invalidateQueries({ queryKey: ["admin", "refund-verifications"] });
    }
  };

  return (
    <ModalFrame
      onClose={requestClose}
      closeDisabled={submitting}
      labelledBy="reject-refund-title"
      className="max-w-lg"
      initialFocusSelector="#reject-reason-input"
    >
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-red-600">
            Reject Refund
          </p>
          <h2 id="reject-refund-title" className="mt-0.5 truncate text-lg font-bold text-slate-900">
            {refund.requestId ? `Reject ${refund.requestId}` : "Reject refund request"}
          </h2>
        </div>
        <button
          type="button"
          onClick={requestClose}
          disabled={submitting}
          aria-label="Close reject refund dialog"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 disabled:opacity-50"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>

      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <section aria-label="Claim summary" className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{clientName}</p>
                <p className="truncate text-xs text-slate-500">{refund.clientEmail || "—"}</p>
                <p className="truncate text-[11px] text-slate-500">
                  {customerMeta.label} · {customerMeta.plan}
                </p>
                <p className="mt-1 font-mono text-[11px] text-slate-500">
                  {refund.requestId || "—"}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-lg font-bold tabular-nums text-slate-900">
                  {formatClaimAmount(refund.amount)}
                </p>
                {globalAccount ? (
                  <p className="text-[10px] tabular-nums text-slate-500">
                    ≈ {formatUsd(refund.amount)} USD
                  </p>
                ) : null}
                <TypeBadge type={refund.type} label={refund.typeLabel} />
              </div>
            </div>
          </section>

          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
            <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">No wallet deduction.</span> The client&apos;s wallet
              balance stays unchanged and the held {formatClaimAmount(refund.amount)}
              {usdHint(refund.amount)} becomes available for future refund requests.
            </p>
          </div>

          <div>
            <label htmlFor="reject-reason-input" className="block text-xs font-semibold text-slate-800">
              Rejection reason <span className="text-red-600">*</span>
            </label>
            <p id="reject-reason-hint" className="mt-0.5 text-[11px] text-slate-500">
              Required. This reason is shown to the client.
            </p>
            <textarea
              id="reject-reason-input"
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (reasonError) setReasonError("");
                setFormError("");
              }}
              rows={4}
              maxLength={MAX_REJECTION_REASON_LENGTH}
              disabled={submitting}
              aria-invalid={reasonError ? "true" : undefined}
              aria-required="true"
              aria-describedby={`reject-reason-hint${reasonError ? " reject-reason-error" : ""}`}
              placeholder="Explain why this refund request is being rejected…"
              className={`${inputClass(Boolean(reasonError))} mt-1.5 resize-y`}
            />
            <div className="mt-1 flex items-start justify-between gap-2">
              <FieldError id="reject-reason-error" message={reasonError} />
              <p className="ml-auto shrink-0 text-[11px] tabular-nums text-slate-400">
                {reason.length}/{MAX_REJECTION_REASON_LENGTH}
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="reject-admin-note" className="block text-xs font-semibold text-slate-800">
              Admin note <span className="font-normal text-slate-400">(optional, visible to client)</span>
            </label>
            <textarea
              id="reject-admin-note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                if (noteError) setNoteError("");
                setFormError("");
              }}
              rows={2}
              maxLength={MAX_ADMIN_NOTE_LENGTH}
              disabled={submitting}
              aria-invalid={noteError ? "true" : undefined}
              aria-describedby={noteError ? "reject-note-error" : undefined}
              placeholder="Optional internal follow-up note for the client…"
              className={`${inputClass(Boolean(noteError))} mt-1.5 resize-y`}
            />
            <div className="mt-1 flex items-start justify-between gap-2">
              <FieldError id="reject-note-error" message={noteError} />
              <p className="ml-auto shrink-0 text-[11px] tabular-nums text-slate-400">
                {note.length}/{MAX_ADMIN_NOTE_LENGTH}
              </p>
            </div>
          </div>

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="break-words">{formError}</span>
            </div>
          ) : null}
        </div>

        <footer className="flex flex-col-reverse gap-2 border-t border-slate-100 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={requestClose}
            disabled={submitting}
            className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                Rejecting…
              </>
            ) : (
              <>
                <XCircle size={15} aria-hidden="true" />
                Reject Request
              </>
            )}
          </button>
        </footer>
      </form>
    </ModalFrame>
  );
}

// ---------------------------------------------------------------------------
// Loading skeleton + page
// ---------------------------------------------------------------------------

const FILTER_HEADINGS = {
  all: "All refund requests",
  pending: "Pending refund requests",
  approved: "Approved refund requests",
  rejected: "Rejected refund requests",
};

function PageSkeleton() {
  return (
    <div className="space-y-5 sm:space-y-6" role="status" aria-label="Loading refund verifications">
      <div className="animate-pulse space-y-2">
        <div className="h-3 w-20 rounded bg-slate-200" />
        <div className="h-7 w-56 rounded bg-slate-200" />
        <div className="h-4 w-80 max-w-full rounded bg-slate-200" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ))}
      </div>
      <div className="h-12 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
    </div>
  );
}

function RefundQueueSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="divide-y divide-slate-100 md:hidden">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="animate-pulse space-y-2.5 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5">
                <div className="h-4 w-28 rounded bg-slate-200" />
                <div className="h-3 w-36 rounded bg-slate-100" />
              </div>
              <div className="h-6 w-20 rounded-full bg-slate-100" />
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 px-2.5 py-2">
              {Array.from({ length: 3 }).map((_, item) => (
                <div key={item} className="h-8 rounded bg-slate-100" />
              ))}
            </div>
            <div className="flex gap-2">
              <div className="h-8 w-20 rounded-lg bg-slate-100" />
              <div className="ml-auto h-8 w-20 rounded-lg bg-slate-100" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden md:block">
        <table className="w-full min-w-[1120px] border-collapse">
          <thead className="border-b border-slate-200 bg-slate-50/90">
            <tr>
              {["Request ID", "Client", "Amount", "Type", "Destination", "Submitted", "Status", "Actions"].map(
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
            {Array.from({ length: 5 }).map((_, row) => (
              <tr key={row} className="animate-pulse">
                {Array.from({ length: 8 }).map((_, cell) => (
                  <td key={cell} className="px-4 py-3.5">
                    <div className="h-4 w-20 rounded bg-slate-100" />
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

export default function AdminRefundVerificationsPage() {
  const { user, loading: authLoading } = useAuth();
  const { profile, loading: adminLoading, access } = useAdmin();
  const settings = useSettings();
  const usdtRate = getUsdtRateFromSettings(settings);
  const queryClient = useQueryClient();
  const seenRefundNotificationsRef = useRef(new Set());

  const role = profile?.role || "";
  const overrides = access?.permissions;
  const isFullAccess = role === ROLES.ADMIN || role === ROLES.DIRECTOR;
  const canView =
    isFullAccess ||
    hasPermission(role, PERMISSIONS.VIEW_DEPOSITS, overrides) ||
    hasPermission(role, PERMISSIONS.APPROVE_DEPOSITS, overrides);
  const canApprove = isFullAccess || hasPermission(role, PERMISSIONS.APPROVE_DEPOSITS, overrides);
  const canReject = isFullAccess || hasPermission(role, PERMISSIONS.REJECT_DEPOSITS, overrides);

  // List / filter state
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("pending");
  const [typeFilter, setTypeFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState("newest");

  // Feedback / modal state
  const [notice, setNotice] = useState("");
  const [detailRefund, setDetailRefund] = useState(null);
  const [approveTarget, setApproveTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [proofTarget, setProofTarget] = useState(null);

  const accessReady = !adminLoading && !authLoading && Boolean(user);

  // --- Query ---------------------------------------------------------------
  const listQuery = useQuery({
    queryKey: [
      "admin",
      "refund-verifications",
      "list",
      { page, status: statusFilter, type: typeFilter, search, dateFrom, dateTo, sort },
    ],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        sort,
      });
      if (statusFilter && statusFilter !== "all") params.set("status", statusFilter);
      if (typeFilter) params.set("type", typeFilter);
      if (search) params.set("search", search);
      if (dateFrom) {
        const iso = toIsoDayStart(dateFrom);
        if (iso) params.set("dateFrom", iso);
      }
      if (dateTo) {
        const iso = toIsoDayEnd(dateTo);
        if (iso) params.set("dateTo", iso);
      }

      const { ok, data } = await authJson(
        `/api/admin/refunds?${params.toString()}`,
        {},
        user
      );
      if (!ok || !data?.success) {
        throw new Error(data?.message || "Failed to load refund requests.");
      }

      const rows = Array.isArray(data.refunds) ? data.refunds : [];
      return {
        refunds: rows,
        total: Number(data.total || 0),
        totalPages: Math.max(1, Number(data.totalPages || 1)),
        stats: { ...EMPTY_STATS, ...(data.stats || {}) },
      };
    },
    enabled: accessReady && canView,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  useSSE({
    uid: canView ? profile?.uid || user?.uid : null,
    onEvent: (type, data) => {
      if (type !== "notify") return;
      const notification = data?.notification;
      if (
        notification?.refType !== "deposit" ||
        !String(notification.type || "").startsWith("deposit_refund_")
      ) {
        return;
      }

      queryClient.invalidateQueries({ queryKey: ["admin", "refund-verifications"] });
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
    onReconnect: () =>
      queryClient.invalidateQueries({ queryKey: ["admin", "refund-verifications"] }),
  });

  // --- Derived state -------------------------------------------------------
  const refunds = listQuery.data?.refunds || [];
  const stats = listQuery.data?.stats || EMPTY_STATS;
  const statsLoading = listQuery.isLoading && !listQuery.data;
  const total = Number(listQuery.data?.total || 0);
  const totalPages = Math.max(1, Number(listQuery.data?.totalPages || 1));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const rangeStart = total === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, total);
  const listError = listQuery.isError
    ? listQuery.error?.message || "Failed to load refund requests."
    : "";
  const refreshing = listQuery.isFetching;
  const lastLoadedAt = listQuery.dataUpdatedAt ? new Date(listQuery.dataUpdatedAt) : null;
  const isFirstLoad = listQuery.isLoading && !listQuery.data;
  const hasActiveFilters = Boolean(search || typeFilter || dateFrom || dateTo || sort !== "newest");

  const counts = {
    all: Number(stats.totalCount || 0),
    pending: Number(stats.pendingCount || 0),
    approved: Number(stats.approvedCount || 0),
    rejected: Number(stats.rejectedCount || 0),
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
  }, [search, statusFilter, typeFilter, dateFrom, dateTo, sort]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 12000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // --- Handlers ------------------------------------------------------------
  const invalidateRefundQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "refund-verifications"] });
  };

  const handleRefresh = async () => {
    await listQuery.refetch();
  };

  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setTypeFilter("");
    setDateFrom("");
    setDateTo("");
    setSort("newest");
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

  const openApprove = (refund) => {
    setNotice("");
    setDetailRefund(null);
    setApproveTarget(refund);
  };

  const openReject = (refund) => {
    setNotice("");
    setDetailRefund(null);
    setRejectTarget(refund);
  };

  const handleApproved = (data) => {
    const refund = data?.refund || approveTarget || {};
    const globalAccount = refundIsGlobal(refund, null);
    const requestId = refund.requestId || "";
    const approvedAmount = refund.amount ?? approveTarget?.amount ?? 0;
    const amountLabel = formatRefundAmount(approvedAmount, globalAccount, usdtRate);
    const amountUsdHint = refundUsdHint(approvedAmount, globalAccount);
    const clientName =
      refund.clientName || refund.clientEmail || approveTarget?.clientName || "the client";
    setApproveTarget(null);
    setDetailRefund(null);
    setNotice(
      `${requestId ? `Refund ${requestId}` : "Refund request"} approved. ${amountLabel}${amountUsdHint} was deducted from ${clientName}'s wallet${
        data?.walletBalanceAfter != null
          ? ` (new balance: ${formatRefundAmount(data.walletBalanceAfter, globalAccount, usdtRate)}${refundUsdHint(data.walletBalanceAfter, globalAccount)})`
          : ""
      }.`
    );
    invalidateRefundQueries();
  };

  const handleRejected = (data) => {
    const refund = data?.refund || rejectTarget || {};
    const requestId = refund.requestId || "";
    setRejectTarget(null);
    setDetailRefund(null);
    setNotice(
      `${requestId ? `Refund ${requestId}` : "Refund request"} rejected. No wallet balance was deducted and the held amount was released.`
    );
    invalidateRefundQueries();
  };

  // --- Access / loading states --------------------------------------------
  if (adminLoading) {
    return <PageSkeleton />;
  }

  if (!user) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 shadow-sm">
        Please sign in to view refund verifications.
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          <ShieldAlert size={22} aria-hidden="true" />
        </span>
        <h1 className="mt-3 text-base font-semibold text-slate-900">Access restricted</h1>
        <p className="mt-1 text-sm text-slate-500">
          Your role does not have permission to view or review refund verifications.
        </p>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
            Verification
          </p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Refund Verifications
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:mt-1 sm:text-sm">
            Review client refund claims, verify payment proof, then approve with a wallet deduction
            or reject without one.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {lastLoadedAt ? (
            <span className="hidden items-center rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs text-slate-500 tabular-nums sm:inline-flex">
              Updated {formatTime(lastLoadedAt)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            aria-label="Refresh refund verifications"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 sm:gap-2 sm:px-4 sm:text-sm"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
            {refreshing ? "Refreshing…" : "Refresh"}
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

      {/* Stats cards */}
      <section aria-label="Refund verification summary" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Pending Review"
          icon={Hourglass}
          tone="amber"
          prominent
          loading={statsLoading}
          value={statsLoading ? "—" : counts.pending.toLocaleString()}
          hint={`$${formatMoney(stats.pendingAmount)} (USD equivalent) awaiting review`}
        />
        <StatCard
          label="Approved Refunds"
          icon={BadgeCheck}
          tone="emerald"
          loading={statsLoading}
          value={statsLoading ? "—" : counts.approved.toLocaleString()}
          hint={`$${formatMoney(stats.approvedAmount)} (USD equivalent) deducted in total`}
        />
        <StatCard
          label="Rejected Refunds"
          icon={XCircle}
          tone="red"
          loading={statsLoading}
          value={statsLoading ? "—" : counts.rejected.toLocaleString()}
          hint={`$${formatMoney(stats.rejectedAmount)} (USD equivalent) released, no deduction`}
        />
        <StatCard
          label="Total Claims"
          icon={ClipboardList}
          tone="slate"
          loading={statsLoading}
          value={statsLoading ? "—" : counts.all.toLocaleString()}
          hint={`$${formatMoney(stats.totalAmount)} (USD equivalent) requested overall`}
        />
      </section>

      {/* Status tabs */}
      <div
        role="group"
        aria-label="Filter refund requests by status"
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm sm:gap-2"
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
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {tab.label}
              <span
                className={`min-w-[24px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums ${
                  active
                    ? "bg-white/20 text-white"
                    : tab.key === "pending" && count > 0
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-100 text-slate-500"
                }`}
              >
                {statsLoading ? "…" : count.toLocaleString()}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <section
        aria-label="Search and filters"
        className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative min-w-[220px] flex-1">
            <label htmlFor="admin-refund-search" className="sr-only">
              Search refund requests
            </label>
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="admin-refund-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search request ID, client name, email, UID, account…"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/15"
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

          <div className="w-full sm:w-[170px]">
            <label
              htmlFor="admin-refund-type"
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400"
            >
              Refund type
            </label>
            <select
              id="admin-refund-type"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/15"
            >
              <option value="">All types</option>
              <option value={REFUND_TYPES.WALLET_BALANCE}>Wallet Balance</option>
              <option value={REFUND_TYPES.ONE_DEPOSIT}>One Deposit</option>
            </select>
          </div>

          <div className="w-[calc(50%-6px)] sm:w-[150px]">
            <label
              htmlFor="admin-refund-date-from"
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400"
            >
              From date
            </label>
            <input
              id="admin-refund-date-from"
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(event) => setDateFrom(event.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none transition hover:border-slate-300 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/15"
            />
          </div>

          <div className="w-[calc(50%-6px)] sm:w-[150px]">
            <label
              htmlFor="admin-refund-date-to"
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400"
            >
              To date
            </label>
            <input
              id="admin-refund-date-to"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => setDateTo(event.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none transition hover:border-slate-300 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/15"
            />
          </div>

          <div className="w-full sm:w-[180px]">
            <label
              htmlFor="admin-refund-sort"
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400"
            >
              Sort by
            </label>
            <select
              id="admin-refund-sort"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/15"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <RotateCcw size={13} aria-hidden="true" /> Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {/* Queue */}
      <section
        aria-label="Refund requests"
        aria-busy={listQuery.isLoading || listQuery.isFetching}
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      >
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 sm:text-base">
              {FILTER_HEADINGS[statusFilter] || "Refund requests"}
            </h2>
            <p className="mt-0.5 text-xs tabular-nums text-slate-500">
              {listQuery.isLoading && !listQuery.data
                ? "Loading…"
                : total > 0
                  ? `Showing ${rangeStart}–${rangeEnd} of ${total.toLocaleString()} request${total === 1 ? "" : "s"}`
                  : "Nothing to show"}
            </p>
          </div>
          {listQuery.isFetching && !listQuery.isLoading ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Loader2 size={13} className="animate-spin" aria-hidden="true" /> Updating…
            </span>
          ) : null}
        </header>

        {listError && refunds.length > 0 ? (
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

        {isFirstLoad ? (
          <RefundQueueSkeleton />
        ) : listError && refunds.length === 0 ? (
          <div className="px-5 py-14 text-center" role="alert">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-500">
              <AlertCircle size={22} aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold text-slate-800">
              We couldn&apos;t load refund requests
            </p>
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
                  {statusFilter === "pending" && !hasActiveFilters
                    ? "No refund requests awaiting review"
                    : "No refund requests match your filters"}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {statusFilter === "pending" && !hasActiveFilters
                    ? "New refund claims will appear here. Approval requires payment proof; rejecting releases the held amount."
                    : "Try adjusting your search, refund type, date range or status."}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                    >
                      Clear filters
                    </button>
                  ) : null}
                  {statusFilter !== "all" ? (
                    <button
                      type="button"
                      onClick={() => setStatusFilter("all")}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                    >
                      View all requests
                    </button>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <Inbox size={22} aria-hidden="true" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-800">No refund requests yet</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Client refund claims will appear here for verification.
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {refunds.map((refund) => {
                const pending = isPendingStatus(refund.status);
                const hasProof = Boolean(refund.hasProof || refund.proof?.available);
                const resolvedAt = refund.submittedAt || refund.createdAt;
                const destName = destinationName(refund);
                const destSub = destinationSubtitle(refund);
                const globalAccount = refundIsGlobal(refund, null);
                const customerMeta = getRefundCustomerMeta(refund, null);
                return (
                  <article
                    key={refund._id}
                    className={`space-y-2.5 border-l-4 p-3.5 ${
                      pending ? "border-l-amber-400 bg-amber-50/40" : "border-l-transparent"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-slate-800">
                            {refund.requestId || "—"}
                          </span>
                          <TypeBadge type={refund.type} label={refund.typeLabel} />
                          {pending ? (
                            <span className="inline-flex items-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                              Needs review
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                          {refund.clientName || "Client"}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {refund.clientEmail || "—"}
                        </p>
                        <p className="truncate text-[10px] text-slate-400">
                          {customerMeta.label} · {customerMeta.plan}
                        </p>
                      </div>
                      <StatusBadge status={refund.status} label={refund.statusLabel} />
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200/70 bg-white/80 px-2.5 py-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                          Amount
                        </span>
                        <span className="block truncate font-bold tabular-nums text-slate-900">
                          {formatRefundAmount(refund.amount, globalAccount, usdtRate)}
                        </span>
                        {globalAccount ? (
                          <span className="block truncate text-[10px] tabular-nums text-slate-400">
                            ≈ {formatUsd(refund.amount)} USD
                          </span>
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                          Submitted
                        </span>
                        <span className="block truncate tabular-nums text-slate-700">
                          {formatDate(resolvedAt) || "—"} · {formatTime(resolvedAt)}
                        </span>
                      </div>
                      <div className="col-span-2 min-w-0">
                        <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                          Destination
                        </span>
                        <span className="block truncate text-slate-700" title={destName}>
                          {destName || "—"}
                        </span>
                        {destSub ? (
                          <span className="block truncate text-[10px] text-slate-400" title={destSub}>
                            {destSub}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {refund.reasonLabel || refund.reason ? (
                      <p className="line-clamp-2 break-words text-xs text-slate-600">
                        {refund.reasonLabel || refund.reason}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2.5">
                      <button
                        type="button"
                        onClick={() => setDetailRefund(refund)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-slate-900"
                      >
                        Details <ChevronRight size={13} aria-hidden="true" />
                      </button>
                      {hasProof ? (
                        <button
                          type="button"
                          onClick={() => setProofTarget(refund)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-700 shadow-sm transition hover:bg-emerald-50"
                        >
                          <Eye size={13} aria-hidden="true" /> Proof
                        </button>
                      ) : null}
                      <span className="flex-1" />
                      {pending && canReject ? (
                        <button
                          type="button"
                          onClick={() => openReject(refund)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 shadow-sm transition hover:bg-red-50"
                        >
                          <XCircle size={13} aria-hidden="true" /> Reject
                        </button>
                      ) : null}
                      {pending && canApprove ? (
                        <button
                          type="button"
                          onClick={() => openApprove(refund)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                        >
                          <CheckCircle2 size={13} aria-hidden="true" /> Approve
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1120px] border-collapse text-left">
                <caption className="sr-only">
                  Client refund requests with client details, amount, destination, status and actions
                </caption>
                <thead className="border-b border-slate-200 bg-slate-50/90">
                  <tr>
                    {[
                      "Request ID",
                      "Client",
                      "Amount",
                      "Type",
                      "Destination",
                      "Submitted",
                      "Status",
                      "Actions",
                    ].map((heading, index) => (
                      <th
                        key={heading}
                        scope="col"
                        className={`whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 ${
                          index === 2 ? "text-right" : ""
                        } ${index === 7 ? "text-right" : ""}`}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {refunds.map((refund) => {
                    const pending = isPendingStatus(refund.status);
                    const hasProof = Boolean(refund.hasProof || refund.proof?.available);
                    const resolvedAt = refund.submittedAt || refund.createdAt;
                    const destName = destinationName(refund);
                    const destSub = destinationSubtitle(refund);
                    const idLabel = refund.requestId || "refund";
                    const globalAccount = refundIsGlobal(refund, null);
                    const customerMeta = getRefundCustomerMeta(refund, null);
                    return (
                      <tr
                        key={refund._id}
                        className={`transition-colors ${
                          pending ? "bg-amber-50/40 hover:bg-amber-50/70" : "hover:bg-slate-50/60"
                        }`}
                      >
                        <td
                          className={`whitespace-nowrap border-l-4 px-4 py-3 align-top ${
                            pending ? "border-l-amber-400" : "border-l-transparent"
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            <span className="font-mono text-xs font-semibold text-slate-800">
                              {refund.requestId || "—"}
                            </span>
                            {refund.requestId ? (
                              <button
                                type="button"
                                onClick={() => copyText(refund.requestId, "Request ID")}
                                aria-label={`Copy request ID ${refund.requestId}`}
                                title="Copy request ID"
                                className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                              >
                                <Copy size={12} aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                          {pending ? (
                            <span className="mt-1 inline-flex items-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                              Needs review
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div
                            className="max-w-[190px] truncate text-[13px] font-semibold text-slate-900"
                            title={refund.clientName || ""}
                          >
                            {refund.clientName || "Client"}
                          </div>
                          <div
                            className="max-w-[190px] truncate text-xs text-slate-500"
                            title={refund.clientEmail || ""}
                          >
                            {refund.clientEmail || "—"}
                          </div>
                          <div className="max-w-[190px] truncate text-[10px] text-slate-400">
                            {customerMeta.label} · {customerMeta.plan}
                          </div>
                          {refund.clientCustomId ? (
                            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                              {refund.clientCustomId}
                            </div>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                          <div className="text-[13px] font-bold tabular-nums text-slate-900">
                            {formatRefundAmount(refund.amount, globalAccount, usdtRate)}
                          </div>
                          {globalAccount ? (
                            <div className="text-[10px] tabular-nums text-slate-400">
                              ≈ {formatUsd(refund.amount)} USD
                            </div>
                          ) : null}
                          <div
                            className="mt-0.5 ml-auto max-w-[120px] truncate text-[11px] text-slate-400"
                            title={refund.paymentMethod || ""}
                          >
                            {refund.paymentMethod || "—"}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 align-top">
                          <TypeBadge type={refund.type} label={refund.typeLabel} />
                        </td>
                        <td className="max-w-[200px] px-4 py-3 align-top">
                          <div
                            className="truncate text-[13px] font-medium text-slate-700"
                            title={destName}
                          >
                            {destName || "—"}
                          </div>
                          <div
                            className="mt-0.5 truncate text-[11px] text-slate-400"
                            title={destSub}
                          >
                            {destSub || "—"}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 align-top">
                          <div className="text-xs font-medium tabular-nums text-slate-700">
                            {formatDate(resolvedAt) || "—"}
                          </div>
                          <div className="text-[11px] tabular-nums text-slate-400">
                            {formatTime(resolvedAt)}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 align-top">
                          <StatusBadge status={refund.status} label={refund.statusLabel} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                          <div className="flex items-center justify-end gap-1.5">
                            {hasProof ? (
                              <button
                                type="button"
                                onClick={() => setProofTarget(refund)}
                                aria-label={`View payment proof for ${idLabel}`}
                                title="View payment proof"
                                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-700 shadow-sm transition hover:bg-emerald-50"
                              >
                                <Eye size={14} aria-hidden="true" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => setDetailRefund(refund)}
                              aria-label={`View details for ${idLabel}`}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                            >
                              Details <ChevronRight size={13} aria-hidden="true" />
                            </button>
                            {pending && canReject ? (
                              <button
                                type="button"
                                onClick={() => openReject(refund)}
                                aria-label={`Reject refund request ${idLabel}`}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 shadow-sm transition hover:bg-red-50"
                              >
                                <XCircle size={13} aria-hidden="true" /> Reject
                              </button>
                            ) : null}
                            {pending && canApprove ? (
                              <button
                                type="button"
                                onClick={() => openApprove(refund)}
                                aria-label={`Approve refund request ${idLabel}`}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                              >
                                <CheckCircle2 size={13} aria-hidden="true" /> Approve
                              </button>
                            ) : null}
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
      {detailRefund ? (
        <RefundDetailModal
          initialRefund={detailRefund}
          user={user}
          canApprove={canApprove}
          canReject={canReject}
          onClose={() => setDetailRefund(null)}
          onViewProof={(refund) => setProofTarget(refund)}
          onApprove={openApprove}
          onReject={openReject}
          onCopy={copyText}
        />
      ) : null}

      {approveTarget ? (
        <ApproveRefundModal
          initialRefund={approveTarget}
          user={user}
          onClose={() => setApproveTarget(null)}
          onApproved={handleApproved}
        />
      ) : null}

      {rejectTarget ? (
        <RejectRefundModal
          initialRefund={rejectTarget}
          user={user}
          onClose={() => setRejectTarget(null)}
          onRejected={handleRejected}
        />
      ) : null}

      {proofTarget ? (
        <RefundProofModal
          refundId={proofTarget._id}
          requestId={proofTarget.requestId}
          proof={proofTarget.proof}
          endpoint={`/api/admin/refunds/${encodeURIComponent(proofTarget._id)}/proof`}
          user={user}
          onClose={() => setProofTarget(null)}
        />
      ) : null}
    </div>
  );
}
