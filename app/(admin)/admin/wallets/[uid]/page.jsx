"use client";

import { use, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Edit3,
  Lock,
  Unlock,
  Wallet,
  Users,
  CreditCard,
  RefreshCw,
  Search,
  X,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  DollarSign,
  ArrowUpRight,
  RotateCcw,
  FileText,
  Settings,
  Shield,
  Bell,
} from "lucide-react";
import { useAdmin } from "../../components/AdminProvider";
import { hasPermission } from "@/lib/permissions";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { authFetch } from "@/lib/authFetch";
import { formatDate, formatDateTime, formatTime } from "@/lib/dateFormat";
import { HighlightedName, HighlightedGroupNo } from "@/app/Component/UserIdentity";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import {
  getUsdtRateFromSettings,
  isGlobalClient,
  usdToUsdt,
  formatUsd,
  formatAmount,
} from "@/lib/currency";
import { WALLET_PERMISSION_DEFS, normalizeWalletPermissions, hasWalletPermission, isWalletFrozen, getWalletStatus } from "@/lib/walletConstants";

const TX_PAGE_SIZE = 25;

const TYPE_FILTERS = [
  { value: "all", label: "All Types" },
  { value: "deposit", label: "Deposit" },
  { value: "admin", label: "Manual Adjustment" },
  { value: "ad_account_topup", label: "Ad Account Top-up" },
  { value: "refund", label: "Refund" },
];

const DIRECTION_FILTERS = [
  { value: "all", label: "All" },
  { value: "credit", label: "Credits (+)" },
  { value: "debit", label: "Debits (−)" },
];

function formatMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function getTypeLabel(type) {
  const labels = {
    deposit: "Deposit",
    admin: "Manual Adjustment",
    ad_account_topup: "Ad Account Top-up",
    refund: "Refund",
  };
  return labels[type] || type;
}

function getTypeStyle(type) {
  if (type === "deposit") return "bg-emerald-50 text-emerald-700";
  if (type === "admin") return "bg-amber-50 text-amber-700";
  if (type === "ad_account_topup") return "bg-blue-50 text-blue-700";
  if (type === "refund") return "bg-rose-50 text-rose-700";
  return "bg-slate-50 text-slate-700";
}

function SkeletonCard() {
  return (
    <article className="animate-pulse space-y-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="h-4 w-40 bg-slate-200 rounded" />
        <div className="h-6 w-20 rounded-full bg-slate-200" />
      </div>
      <div className="grid grid-cols-4 gap-3 text-[11px]">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i}>
            <div className="h-3 w-16 bg-slate-200 rounded mb-1" />
            <div className="h-6 w-20 bg-slate-200 rounded" />
          </div>
        ))}
      </div>
    </article>
  );
}

function SkeletonTxRow() {
  return (
    <tr className="animate-pulse">
      <td className="px-4 py-3"><div className="h-3 w-28 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3"><div className="h-5 w-16 rounded-full bg-slate-200" /></td>
      <td className="px-4 py-3"><div className="h-3 w-40 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3 text-right"><div className="ml-auto h-4 w-18 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3 text-right"><div className="ml-auto h-4 w-18 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3"><div className="h-3 w-24 bg-slate-200 rounded" /></td>
    </tr>
  );
}

export default function WalletDetailPage({ params }) {
  const { uid } = use(params);
  const router = useRouter();
  const { profile, access } = useAdmin();
  const { user } = useAuth();
  const settings = useSettings();
  const usdtRate = getUsdtRateFromSettings(settings);
  const role = profile?.role || "customer";
  const livePerms = access?.permissions;
  const canManageWallets = hasPermission(role, "manage_wallets", livePerms) || role === "admin" || role === "director";
  const canViewWallets = hasPermission(role, "view_wallets", livePerms) || role === "admin" || role === "director";

  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Transaction state
  const [transactions, setTransactions] = useState([]);
  const [txLoading, setTxLoading] = useState(true);
  const [txError, setTxError] = useState("");
  const [txPage, setTxPage] = useState(1);
  const [txTotalPages, setTxTotalPages] = useState(1);
  const [txTotal, setTxTotal] = useState(0);
  const [txSummary, setTxSummary] = useState(null);
  const [txType, setTxType] = useState("all");
  const [txDirection, setTxDirection] = useState("all");
  const [txStartDate, setTxStartDate] = useState("");
  const [txEndDate, setTxEndDate] = useState("");
  const [txSearch, setTxSearch] = useState("");

  // UI state
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustForm, setAdjustForm] = useState({ action: "credit", amount: "", reason: "" });
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [permissionsDirty, setPermissionsDirty] = useState(false);
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [editedPermissions, setEditedPermissions] = useState({});

  const loadWallet = useCallback(async () => {
    if (!user?.uid) return;
    setLoading(true);
    setError("");
    try {
      const res = await authFetch(`/api/admin/wallets/${encodeURIComponent(uid)}`, {}, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load wallet");
      setWallet(data.wallet);
      // Initialize edited permissions from current
      if (data.wallet?.walletPermissions) {
        setEditedPermissions({ ...data.wallet.walletPermissions });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [uid, user]);

  const loadTransactions = useCallback(async () => {
    if (!user?.uid) return;
    setTxLoading(true);
    setTxError("");
    try {
      const params = new URLSearchParams({
        type: txType,
        direction: txDirection,
        page: txPage.toString(),
        limit: TX_PAGE_SIZE.toString(),
      });
      if (txStartDate) params.set("startDate", txStartDate);
      if (txEndDate) params.set("endDate", txEndDate);
      if (txSearch) params.set("search", txSearch);

      const res = await authFetch(`/api/admin/wallets/${encodeURIComponent(uid)}/transactions?${params.toString()}`, {}, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load transactions");
      setTransactions(data.logs || []);
      setTxTotal(data.total || 0);
      setTxTotalPages(data.totalPages || 1);
      setTxSummary(data.summary || null);
    } catch (err) {
      setTxError(err.message);
    } finally {
      setTxLoading(false);
    }
  }, [uid, user, txType, txDirection, txPage, txStartDate, txEndDate, txSearch]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadWallet();
  }, [loadWallet]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadTransactions();
  }, [loadTransactions]);

  const handleTxFilterChange = (setter, value) => {
    setter(value);
    setTxPage(1);
  };

  const clearTxFilters = () => {
    setTxType("all");
    setTxDirection("all");
    setTxStartDate("");
    setTxEndDate("");
    setTxSearch("");
    setTxPage(1);
  };

  const hasTxFilters = txType !== "all" || txDirection !== "all" || txStartDate || txEndDate || txSearch;

  // Adjust balance modal
  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    const amount = Number(adjustForm.amount);
    if (!amount || amount <= 0) {
      Swal.fire("Invalid amount", "Enter a valid positive amount.", "warning");
      return;
    }
    setAdjustSaving(true);
    try {
      const res = await authFetch(`/api/admin/wallets/${encodeURIComponent(uid)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "adjust_balance",
          adjustAction: adjustForm.action,
          amount,
          reason: adjustForm.reason.trim(),
        }),
      }, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to adjust balance");
      await Swal.fire({ icon: "success", title: "Balance Updated", timer: 1500, showConfirmButton: false });
      setShowAdjustModal(false);
      setAdjustForm({ action: "credit", amount: "", reason: "" });
      loadWallet();
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setAdjustSaving(false);
    }
  };

  // Save permissions
  const handleSavePermissions = async () => {
    setSavingPermissions(true);
    try {
      const res = await authFetch(`/api/admin/wallets/${encodeURIComponent(uid)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_permissions", permissions: editedPermissions }),
      }, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to update permissions");
      await Swal.fire({ icon: "success", title: "Permissions Updated", timer: 1500, showConfirmButton: false });
      setPermissionsDirty(false);
      loadWallet();
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setSavingPermissions(false);
    }
  };

  // Toggle freeze/unfreeze
  const handleToggleFreeze = async (freeze) => {
    const result = await Swal.fire({
      icon: "warning",
      title: freeze ? "Freeze Wallet?" : "Unfreeze Wallet?",
      text: freeze
        ? "This will block all wallet operations for the customer (deposits, top-ups, refunds)."
        : "This will restore all wallet operations for the customer.",
      input: "textarea",
      inputLabel: "Reason (optional)",
      inputPlaceholder: "Enter reason for audit log...",
      showCancelButton: true,
      confirmButtonColor: freeze ? "#dc2626" : "#16a34a",
      confirmButtonText: freeze ? "Yes, freeze" : "Yes, unfreeze",
      cancelButtonText: "Cancel",
    });

    if (!result.isConfirmed) return;

    try {
      const res = await authFetch(`/api/admin/wallets/${encodeURIComponent(uid)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_status",
          status: freeze ? "frozen" : "active",
          reason: result.value || "",
        }),
      }, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to update wallet status");
      await Swal.fire({ icon: "success", title: freeze ? "Wallet Frozen" : "Wallet Unfrozen", timer: 1500, showConfirmButton: false });
      loadWallet();
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    }
  };

  const formatDisplayBalance = (balance) => {
    const bal = Number(balance || 0);
    if (wallet?.user && isGlobalClient(wallet.user.customerType)) {
      const usdt = usdToUsdt(bal, usdtRate);
      return (
        <>
          <span className="font-bold text-slate-900 tabular-nums">{formatAmount(usdt)} <span className="text-base font-medium text-slate-500 ml-1">USDT</span></span>
          <span className="block text-sm text-slate-400 tabular-nums mt-1" title={formatUsd(bal)}>≈ {formatUsd(bal)} USD</span>
        </>
      );
    }
    return <span className="font-bold text-slate-900 tabular-nums text-3xl">${formatMoney(bal)}</span>;
  };

  const getInitials = (name, email) => {
    const source = (name || email || "U").trim();
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return source.slice(0, 2).toUpperCase();
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-label="Loading wallet">
        <div className="animate-pulse flex items-center gap-3">
          <div className="h-8 w-8 rounded-xl bg-slate-200" />
          <div className="h-6 w-48 bg-slate-200 rounded" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="animate-pulse rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="h-4 w-24 bg-slate-200 rounded mb-2" />
              <div className="h-8 w-32 bg-slate-200 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-7xl">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
          <XCircle className="mx-auto h-10 w-10 text-red-500" />
          <h1 className="mt-3 text-lg font-semibold text-red-700">Failed to Load Wallet</h1>
          <p className="mt-1 text-sm text-red-600">{error}</p>
          <button onClick={loadWallet} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        </div>
      </div>
    );
  }

  if (!wallet) {
    return (
      <div className="mx-auto w-full max-w-7xl">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <Wallet className="mx-auto h-10 w-10 text-slate-300" />
          <h1 className="mt-3 text-lg font-semibold text-slate-900">Wallet Not Found</h1>
          <p className="mt-1 text-sm text-slate-500">No wallet exists for this user.</p>
          <Link href="/admin/wallets" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-secondary px-4 py-2 text-sm font-semibold text-white hover:brightness-95">
            <ArrowLeft className="h-4 w-4" /> Back to Wallets
          </Link>
        </div>
      </div>
    );
  }

  const userData = wallet.user;
  const frozen = wallet.frozen;
  const statusInfo = getWalletStatus(userData);
  const permissions = wallet.walletPermissions || normalizeWalletPermissions({});
  const overallStats = wallet.overallStats || {};
  const typeStats = wallet.typeStats || [];
  const adAccounts = wallet.adAccounts || [];
  const bankAccounts = wallet.bankAccounts || [];

  const isGlobal = isGlobalClient(userData?.customerType);

  return (
    <div className="min-w-0 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href="/admin/wallets"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Wallets
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full sm:w-auto">
          <div className="flex items-center gap-3">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
              style={{ background: `linear-gradient(135deg, ${settings?.primaryColor || "#135B9A"}, ${settings?.secondaryColor || "#F48E2B"})` }}
            >
              {getInitials(userData.displayName, userData.email)}
            </span>
            <div>
              <HighlightedName name={userData.displayName || userData.email || userData.uid} className="text-lg font-bold text-slate-900" />
              <p className="mt-0.5 text-sm text-slate-500">{userData.email}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                  <Wallet className="h-3 w-3" /> {userData.customId || "—"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 font-mono">
                  {userData.uid?.slice(0, 12)}...
                </span>
                {isGlobal && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">USDT Account</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${statusInfo.badge}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dot}`} /> {statusInfo.label}
            </span>
            {canManageWallets && (
              <>
                <button
                  type="button"
                  onClick={() => setShowAdjustModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
                >
                  <DollarSign className="h-4 w-4" /> Adjust Balance
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleFreeze(!frozen)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold shadow-sm transition ${frozen
                    ? "bg-emerald-100 text-emerald-700 border-emerald-200 hover:bg-emerald-200"
                    : "bg-red-100 text-red-700 border-red-200 hover:bg-red-200"
                  }`}
                >
                  {frozen ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  {frozen ? "Unfreeze" : "Freeze"}
                </button>
                <button
                  type="button"
                  onClick={loadWallet}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
                >
                  <RefreshCw className="h-4 w-4" /> Refresh
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {frozen && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-center gap-3 text-sm text-red-700">
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div>
            <span className="font-semibold">Wallet Frozen:</span> All customer operations (deposits, top-ups, refunds) are blocked.
            {userData?.freezeReason && <span className="ml-2"> Reason: {userData.freezeReason}</span>}
          </div>
        </div>
      )}

      {/* Balance Hero Card */}
      <article className="relative overflow-hidden rounded-2xl border bg-white p-5 shadow-sm sm:rounded-2xl sm:p-6">
        {frozen && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-red-500" />}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Current Wallet Balance</p>
            {formatDisplayBalance(userData?.availableBalance || 0)}
          </div>
          <div className="flex flex-wrap items-center gap-3 md:ml-auto">
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-center min-w-[140px]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Total Earned</p>
              <p className="mt-1 font-bold text-slate-900 tabular-nums text-lg">${formatMoney(userData?.totalEarned || 0)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 text-center min-w-[140px]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Transactions</p>
              <p className="mt-1 font-bold text-slate-900 tabular-nums text-lg">{overallStats.txCount?.toLocaleString() || 0}</p>
            </div>
          </div>
        </div>
      </article>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Credited (All Time)</p>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600"><ArrowUpRight className="h-4 w-4" /></span>
          </div>
          <p className="mt-2 font-bold text-emerald-700 tabular-nums text-xl">${formatMoney(overallStats.totalCredited || 0)}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Debited (All Time)</p>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600"><ArrowUpRight className="h-4 w-4" /></span>
          </div>
          <p className="mt-2 font-bold text-rose-700 tabular-nums text-xl">${formatMoney(overallStats.totalDebited || 0)}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Net Flow</p>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><DollarSign className="h-4 w-4" /></span>
          </div>
          <p className={`mt-2 font-bold text-slate-900 tabular-nums text-xl ${overallStats.net >= 0 ? "text-emerald-700" : "text-rose-700"}`}>${formatMoney(Math.abs(overallStats.net || 0))}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">First Transaction</p>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><FileText className="h-4 w-4" /></span>
          </div>
          <p className="mt-2 font-medium text-slate-700 text-sm">{overallStats.firstTxAt ? formatDate(overallStats.firstTxAt) : "—"}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Last Transaction</p>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><FileText className="h-4 w-4" /></span>
          </div>
          <p className="mt-2 font-medium text-slate-700 text-sm">{overallStats.lastTxAt ? `${formatDate(overallStats.lastTxAt)} ${formatTime(overallStats.lastTxAt)}` : "—"}</p>
        </article>
      </div>

      {/* Main Grid */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Left Column - Details & Permissions */}
        <div className="lg:col-span-2 space-y-5">
          {/* Account Details */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Users className="h-5 w-5 text-secondary" /> Account Details
            </h2>
            <dl className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Firebase UID</dt>
                <dd className="mt-0.5 font-mono text-slate-700 break-all">{userData.uid}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Wallet ID</dt>
                <dd className="mt-0.5 font-mono text-slate-700">{userData.customId || "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Display Name</dt>
                <dd className="mt-0.5 text-slate-700">{userData.displayName || "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Email</dt>
                <dd className="mt-0.5 text-slate-700">{userData.email}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Phone</dt>
                <dd className="mt-0.5 text-slate-700">{userData.phoneNumber || "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Role</dt>
                <dd className="mt-0.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-600 capitalize">{userData.role || "customer"}</span>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Customer Type</dt>
                <dd className="mt-0.5">
                  {isGlobal ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">Global Client (USDT)</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600">BDT Client</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Account Status</dt>
                <dd className="mt-0.5">
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${statusInfo.badge}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dot}`} /> {statusInfo.label}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Group No</dt>
                <dd className="mt-0.5">
                  <HighlightedGroupNo groupNo={userData.groupName} className="font-mono text-slate-700" showEmpty fallback="No group" />
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Currency</dt>
                <dd className="mt-0.5 font-semibold text-slate-700">{isGlobal ? "USDT" : "USD"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">USDT Rate</dt>
                <dd className="mt-0.5 text-slate-700">{isGlobal ? `1 USDT = ${usdtRate.toFixed(6)} USD` : "N/A"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Created At</dt>
                <dd className="mt-0.5 text-slate-700">{userData.createdAt ? `${formatDate(userData.createdAt)} ${formatTime(userData.createdAt)}` : "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Last Login</dt>
                <dd className="mt-0.5 text-slate-700">{userData.lastLoginAt ? `${formatDate(userData.lastLoginAt)} ${formatTime(userData.lastLoginAt)}` : "—"}</dd>
              </div>
            </dl>
          </section>

          {/* Wallet Permissions */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Shield className="h-5 w-5 text-secondary" /> Wallet Permissions
                </h2>
                <p className="mt-1 text-sm text-slate-500">Control which operations are allowed for this wallet. Changes take effect immediately.</p>
              </div>
              {canManageWallets && permissionsDirty && (
                <button
                  type="button"
                  onClick={handleSavePermissions}
                  disabled={savingPermissions}
                  className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-40"
                  style={{ backgroundColor: "#F48E2B" }}
                >
                  <CheckCircle2 className="h-4 w-4" /> {savingPermissions ? "Saving..." : "Save Changes"}
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {WALLET_PERMISSION_DEFS.map((def) => {
                const enabled = permissions[def.key] ?? def.default;
                return (
                  <label
                    key={def.key}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                      enabled ? "border-emerald-200 bg-emerald-50/50" : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => {
                        setEditedPermissions((prev) => ({ ...prev, [def.key]: e.target.checked }));
                        setPermissionsDirty(true);
                      }}
                      disabled={!canManageWallets}
                      className="mt-0.5 h-4 w-4 accent-emerald-500"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">{def.label}</span>
                        {!canManageWallets && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">View Only</span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">{def.description}</p>
                      <p className="mt-1 text-[10px] font-mono text-slate-400">Key: {def.key}</p>
                    </div>
                  </label>
                );
              })}
            </div>

            {!canManageWallets && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                You have view-only access. Only Admins or roles with &ldquo;Manage Wallets&rdquo; permission can modify these settings.
              </div>
            )}
          </section>

          {/* Staff Access Note */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Settings className="h-5 w-5 text-secondary" /> Staff Access to Wallets Module
            </h2>
            <p className="text-sm text-slate-600">
              The ability for staff members to access the <strong>Wallets</strong> section in the admin sidebar
              is controlled via <strong>Roles &amp; Permissions</strong>. Assign the <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">view_wallets</code>
              and <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">manage_wallets</code> permissions to the appropriate roles.
            </p>
            <Link
              href="/admin/roles"
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-secondary hover:text-primary-700"
            >
              <Shield className="h-4 w-4" /> Manage Role Permissions
            </Link>
          </section>
        </div>

        {/* Right Column - Linked Accounts */}
        <div className="space-y-5">
          {/* Linked Ad Accounts */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-secondary" /> Linked Ad Accounts
              </h2>
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-600">
                {adAccounts.length}
              </span>
            </div>
            {adAccounts.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">No ad accounts linked</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {adAccounts.map((acc) => (
                  <button
                    key={acc._id}
                    type="button"
                    onClick={() => window.open(`/admin/ad-accounts/${acc._id}`, "_blank")}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-100 bg-white p-3 text-left transition hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{acc.metaAccountName || acc.name || acc.accountId || "Ad Account"}</p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 font-mono">{acc.accountId}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        acc.status === "active" ? "bg-emerald-50 text-emerald-700" :
                        acc.status === "disabled" ? "bg-red-50 text-red-700" :
                        "bg-amber-50 text-amber-700"
                      }`}>
                        {acc.status || "—"}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Bank / Payout Accounts */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Users className="h-5 w-5 text-secondary" /> Payout Accounts
              </h2>
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-600">
                {bankAccounts.length}
              </span>
            </div>
            {bankAccounts.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">No payout accounts configured</p>
            ) : (
              <div className="space-y-2">
                {bankAccounts.map((ba) => (
                  <div key={ba._id} className="rounded-lg border border-slate-100 bg-white p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                          style={{ backgroundColor: ba.color || "#135B9A" }}
                        >
                          {ba.shortCode || ba.bankName?.slice(0, 2).toUpperCase() || "BA"}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{ba.bankName}</p>
                          <p className="mt-0.5 truncate text-xs text-slate-500 font-mono">{ba.accountNumber}</p>
                        </div>
                      </div>
                      {ba.referenceId && <span className="text-xs text-slate-400 font-mono shrink-0">Ref: {ba.referenceId}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Transaction History */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Transaction History</h2>
              <p className="mt-0.5 text-sm text-slate-500">Complete wallet transaction log with filters and search</p>
            </div>
            {txSummary && (
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  Credited: <span className="tabular-nums">${formatMoney(txSummary.totalCredited || 0)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
                  Debited: <span className="tabular-nums">${formatMoney(txSummary.totalDebited || 0)}</span>
                </span>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${txSummary.net >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                  Net: <span className="tabular-nums">${formatMoney(Math.abs(txSummary.net || 0))}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  Count: <span className="tabular-nums">{txSummary.count?.toLocaleString() || 0}</span>
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Transaction Filters */}
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={txType}
              onChange={(e) => handleTxFilterChange(setTxType, e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white shrink-0"
            >
              {TYPE_FILTERS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>

            <select
              value={txDirection}
              onChange={(e) => handleTxFilterChange(setTxDirection, e.target.value)}
              className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white shrink-0"
            >
              {DIRECTION_FILTERS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>

            <div className="relative sm:min-w-[180px]">
              <label htmlFor="tx-from" className="sr-only">From date</label>
              <input
                id="tx-from"
                type="date"
                value={txStartDate}
                max={txEndDate || new Date().toISOString().split("T")[0]}
                onChange={(e) => handleTxFilterChange(setTxStartDate, e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-8 text-sm text-slate-700 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
              />
            </div>
            <div className="relative sm:min-w-[180px]">
              <label htmlFor="tx-to" className="sr-only">To date</label>
              <input
                id="tx-to"
                type="date"
                value={txEndDate}
                min={txStartDate || undefined}
                max={new Date().toISOString().split("T")[0]}
                onChange={(e) => handleTxFilterChange(setTxEndDate, e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-8 text-sm text-slate-700 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
              />
            </div>

            <div className="relative flex-1 sm:min-w-[200px] sm:max-w-md">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={txSearch}
                onChange={(e) => handleTxFilterChange(setTxSearch, e.target.value)}
                placeholder="Search description, reference..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 outline-none"
              />
              {txSearch && (
                <button
                  type="button"
                  onClick={() => handleTxFilterChange(setTxSearch, "")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <span className="text-[12px]">✕</span>
                </button>
              )}
            </div>

            {hasTxFilters && (
              <button
                type="button"
                onClick={clearTxFilters}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
              >
                <X className="h-4 w-4" /> Clear
              </button>
            )}
          </div>
        </div>

        {/* Transaction Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-slate-50 text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                <th className="py-3 px-4 whitespace-nowrap">Date</th>
                <th className="py-3 px-4 whitespace-nowrap">Type</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Balance After</th>
                <th className="py-3 px-4 whitespace-nowrap">Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {txLoading ? (
                Array.from({ length: 5 }).map((_, i) => <SkeletonTxRow key={i} />)
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="font-semibold text-slate-700">No transactions found</p>
                    <p className="mt-1 text-xs text-slate-400">Try adjusting your filters</p>
                  </td>
                </tr>
              ) : (
                transactions.map((log) => {
                  const amount = Number(log.amount || 0);
                  const isCredit = amount > 0;
                  return (
                    <tr key={log._id} className="hover:bg-slate-50/40 transition-colors">
                      <td className="py-3 px-4 text-xs text-slate-400 align-top whitespace-nowrap">
                        <div>{formatDate(log.createdAt)}</div>
                        <div className="text-slate-300">{formatTime(log.createdAt)}</div>
                      </td>
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getTypeStyle(log.type)}`}>
                          {getTypeLabel(log.type)}
                        </span>
                      </td>
                      <td className="py-3 px-4 align-top max-w-[300px]">
                        <p className="text-sm text-slate-700 truncate" title={log.description || ""}>{log.description || "—"}</p>
                        {log.referenceType && log.referenceId && (
                          <p className="mt-0.5 text-[11px] text-slate-400 font-mono truncate">{log.referenceType}: {log.referenceId}</p>
                        )}
                      </td>
                      <td className={`py-3 px-4 font-medium align-top text-right whitespace-nowrap tabular-nums ${isCredit ? "text-emerald-600" : "text-rose-600"}`}>
                        <span className="block">{isCredit ? "+" : "−"}${formatMoney(Math.abs(amount))}</span>
                        {isGlobal && (
                          <span className="block text-[10px] font-normal text-slate-400">{isCredit ? "+" : "−"} {formatAmount(usdToUsdt(Math.abs(amount), usdtRate))} USDT</span>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap tabular-nums font-medium text-slate-900">
                        <span className="block">${formatMoney(log.balanceAfter)}</span>
                        {isGlobal && (
                          <span className="block text-[10px] font-normal text-slate-400">{formatAmount(usdToUsdt(log.balanceAfter, usdtRate))} USDT</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 align-top whitespace-nowrap font-mono">
                        {log.referenceId || "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {!txLoading && txTotal > 0 && txTotalPages > 1 && (
          <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-6 sm:py-4 rounded-b-xl flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs tabular-nums text-slate-500 sm:text-sm">
              Page {txPage} of {txTotalPages} · {txTotal.toLocaleString()} transactions
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={txPage <= 1}
                onClick={() => setTxPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <ChevronLeft size={14} />
                <span className="hidden sm:inline">Previous</span>
              </button>
              <button
                type="button"
                disabled={txPage >= txTotalPages}
                onClick={() => setTxPage((p) => Math.min(txTotalPages, p + 1))}
                aria-label="Next page"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}