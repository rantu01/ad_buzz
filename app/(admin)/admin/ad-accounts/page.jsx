"use client";

/* eslint-disable react-hooks/set-state-in-effect */
// Data-loading effects follow the same pattern as the existing dashboard
// pages: loading flags are set synchronously, then resolved asynchronously.

import { useEffect, useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import {
  Megaphone,
  RefreshCw,
  UserPlus,
  UserX,
  ExternalLink,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  SlidersHorizontal,
  RotateCcw,
  Trash2,
  User,
  Hash,
} from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useAdmin } from "../components/AdminProvider";
import { hasSectionPermission, ROLES } from "@/lib/permissions";
import { adminJson } from "@/lib/adminFetch";
import useAdAccountRealtime from "@/app/Component/Hooks/useAdAccountRealtime";
import { formatDate, formatDateTime } from "@/lib/dateFormat";
import { HighlightedName } from "@/app/Component/UserIdentity";

const ITEMS_PER_PAGE = 20;
const EMPTY_ARRAY = [];
const EM_DASH = "\u2014";

function timeAgo(date) {
  if (!date) return EM_DASH;
  const diffMs = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function getCleanActId(acc) {
  return String(acc?.metaAccountId || acc?.accountId || "").replace(/^act_/, "").trim();
}

function getAdsManagerUrl(acc) {
  const actId = getCleanActId(acc);
  if (!actId) return "";
  return `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${encodeURIComponent(actId)}`;
}

function parseOptionalNumber(val) {
  if (val === "" || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function computeRangeBounds(values, fallbackMax = 1000) {
  let minVal = 0;
  let maxVal = fallbackMax;
  if (values.length > 0) {
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    minVal = rawMin < 0 ? Math.floor(rawMin / 10) * 10 : 0;
    const targetMax = Math.max(rawMax, minVal + 100);
    if (targetMax <= 500) maxVal = Math.ceil(targetMax / 50) * 50;
    else if (targetMax <= 5000) maxVal = Math.ceil(targetMax / 100) * 100;
    else maxVal = Math.ceil(targetMax / 500) * 500;
  }
  const span = maxVal - minVal;
  const step = span > 2000 ? 10 : span > 200 ? 5 : 1;
  return { min: minVal, max: maxVal, step };
}

function formatSliderCurrency(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "$0";
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function DualRangeSlider({
  label,
  minBound,
  maxBound,
  step = 1,
  minValue,
  maxValue,
  onMinChange,
  onMaxChange,
  idPrefix,
}) {
  const safeMax = maxBound > minBound ? maxBound : minBound + 100;
  const span = safeMax - minBound;

  const parsedMin = parseOptionalNumber(minValue);
  const parsedMax = parseOptionalNumber(maxValue);

  const currentMin = Math.max(minBound, Math.min(parsedMin ?? minBound, safeMax));
  const currentMax = Math.min(safeMax, Math.max(parsedMax ?? safeMax, minBound));

  const leftPct = Math.max(0, Math.min(100, ((currentMin - minBound) / span) * 100));
  const rightPct = Math.max(0, Math.min(100, ((currentMax - minBound) / span) * 100));
  const isFiltered = minValue !== "" || maxValue !== "";

  const handleMinSlider = (e) => {
    const raw = Number(e.target.value);
    const clamped = Math.min(raw, currentMax);
    onMinChange(clamped <= minBound ? "" : String(clamped));
  };

  const handleMaxSlider = (e) => {
    const raw = Number(e.target.value);
    const clamped = Math.max(raw, currentMin);
    onMaxChange(clamped >= safeMax ? "" : String(clamped));
  };

  const handleMinInput = (e) => {
    onMinChange(e.target.value);
  };

  const handleMaxInput = (e) => {
    onMaxChange(e.target.value);
  };

  const thumbBase =
    "pointer-events-none absolute inset-0 h-6 w-full appearance-none bg-transparent " +
    "[&::-webkit-slider-runnable-track]:bg-transparent [&::-webkit-slider-runnable-track]:h-1.5 " +
    "[&::-moz-range-track]:bg-transparent [&::-moz-range-track]:h-1.5 " +
    "[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none " +
    "[&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:rounded-full " +
    "[&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white " +
    "[&::-webkit-slider-thumb]:shadow-md [&::-webkit-slider-thumb]:cursor-grab " +
    "[&::-webkit-slider-thumb]:active:cursor-grabbing [&::-webkit-slider-thumb]:transition-transform " +
    "[&::-webkit-slider-thumb]:hover:scale-110 " +
    "[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 " +
    "[&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white " +
    "[&::-moz-range-thumb]:shadow-md [&::-moz-range-thumb]:cursor-grab " +
    "[&::-moz-range-thumb]:active:cursor-grabbing [&::-moz-range-thumb]:transition-transform " +
    "[&::-moz-range-thumb]:hover:scale-110";

  return (
    <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 truncate">
          {label}
        </span>
        <span
          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
            isFiltered
              ? "bg-primary text-white"
              : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200"
          }`}
        >
          {formatSliderCurrency(currentMin)} – {formatSliderCurrency(currentMax)}
        </span>
      </div>

      {/* Dual-handle slider track */}
      <div className="relative h-6 flex items-center select-none">
        <div className="h-1.5 w-full rounded-full bg-slate-200" />
        <div
          className="absolute h-1.5 rounded-full bg-primary pointer-events-none"
          style={{
            left: `${leftPct}%`,
            width: `${Math.max(0, rightPct - leftPct)}%`,
          }}
        />
        <input
          id={`${idPrefix}-min-slider`}
          type="range"
          min={minBound}
          max={safeMax}
          step={step}
          value={currentMin}
          onChange={handleMinSlider}
          aria-label={`${label} minimum`}
          className={`${thumbBase} ${
            leftPct > 90 ? "z-30" : "z-20"
          } [&::-webkit-slider-thumb]:bg-primary [&::-moz-range-thumb]:bg-primary`}
        />
        <input
          id={`${idPrefix}-max-slider`}
          type="range"
          min={minBound}
          max={safeMax}
          step={step}
          value={currentMax}
          onChange={handleMaxSlider}
          aria-label={`${label} maximum`}
          className={`${thumbBase} z-20 [&::-webkit-slider-thumb]:bg-[#F48E2B] [&::-moz-range-thumb]:bg-[#F48E2B]`}
        />
      </div>

      {/* Synced Min / Max numeric inputs */}
      <div className="grid grid-cols-2 gap-2">
        <input
          type="number"
          step="any"
          placeholder={`Min (${minBound})`}
          value={minValue}
          onChange={handleMinInput}
          aria-label={`${label} minimum value`}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
        />
        <input
          type="number"
          step="any"
          placeholder={`Max (${safeMax})`}
          value={maxValue}
          onChange={handleMaxInput}
          aria-label={`${label} maximum value`}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 tabular-nums focus:border-secondary focus:outline-none focus:ring-2 focus:ring-secondary/20"
        />
      </div>
    </div>
  );
}

function StatusBadge({ status }) {
  const isActive = status === 1;
  const isDisabled = status === 2 || status >= 100;
  let label = "Unknown";
  switch (status) {
    case 1: label = "Active"; break;
    case 2: label = "Disabled"; break;
    case 3: label = "Inactive"; break;
    case 7: label = "Pending Risk Review"; break;
    case 8: label = "Pending Settlement"; break;
    case 9: label = "In Grace Period"; break;
    case 100: label = "Pending Closure"; break;
    case 101: label = "Closed"; break;
  }
  const toneClass = isActive
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : isDisabled
      ? "bg-red-50 text-red-700 border-red-200"
      : "bg-amber-50 text-amber-700 border-amber-200";
  const dotClass = isActive
    ? "bg-emerald-500"
    : isDisabled
      ? "bg-red-500"
      : "bg-amber-500";
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${toneClass}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function AccountSkeletonRow({ showUser }) {
  return (
    <tr className="animate-pulse">
      <td className="px-4 py-4 sm:px-5">
        <div className="h-4 w-44 rounded bg-slate-200" />
        <div className="mt-2 h-3 w-28 rounded bg-slate-100" />
      </td>
      <td className="px-4 py-4 sm:px-5">
        <div className="h-6 w-20 rounded-full bg-slate-200" />
      </td>
      <td className="px-4 py-4 sm:px-5">
        <div className="space-y-2">
          <div className="h-3 w-48 rounded bg-slate-200" />
          <div className="h-3 w-44 rounded bg-slate-100" />
          <div className="h-3 w-40 rounded bg-slate-100" />
        </div>
      </td>
      <td className="px-4 py-4 sm:px-5">
        <div className="h-5 w-20 rounded bg-slate-200" />
      </td>
      {showUser && (
        <td className="px-4 py-4 sm:px-5">
          <div className="h-4 w-28 rounded bg-slate-200" />
          <div className="mt-2 h-3 w-20 rounded bg-slate-100" />
        </td>
      )}
      <td className="px-4 py-4 sm:px-5">
        <div className="h-4 w-24 rounded bg-slate-100" />
      </td>
      <td className="px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-1.5">
          <div className="h-7 w-28 rounded-lg bg-slate-200" />
          <div className="h-7 w-28 rounded-lg bg-slate-200" />
        </div>
      </td>
    </tr>
  );
}

export default function AdminAdAccountsPage() {
  const { user } = useAuth();
  const { profile, access } = useAdmin();
  const role = profile?.role || "customer";
  const isAdmin = role === ROLES.ADMIN || role === ROLES.DIRECTOR;

  // Section-based permissions
  const canRead = hasSectionPermission(role, "ad_accounts", "read", access?.permissions);
  const canCreate = hasSectionPermission(role, "ad_accounts", "create", access?.permissions);
  const canUpdate = hasSectionPermission(role, "ad_accounts", "update", access?.permissions);
  const canDelete = hasSectionPermission(role, "ad_accounts", "delete", access?.permissions);
  const canTopUp = hasSectionPermission(role, "ad_account_topup", "create", access?.permissions);

  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [assignFilter, setAssignFilter] = useState("");
  const [remainingMin, setRemainingMin] = useState("");
  const [remainingMax, setRemainingMax] = useState("");
  const [metaBalanceMin, setMetaBalanceMin] = useState("");
  const [metaBalanceMax, setMetaBalanceMax] = useState("");
  const [topupMin, setTopupMin] = useState("");
  const [topupMax, setTopupMax] = useState("");
  const [topupDateFrom, setTopupDateFrom] = useState("");
  const [topupDateTo, setTopupDateTo] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [savingAccounts, setSavingAccounts] = useState({});
  const [lastManualRefresh, setLastManualRefresh] = useState(null);

  const [assignModal, setAssignModal] = useState(false);
  const [assignTab, setAssignTab] = useState("accounts");
  const [importModal, setImportModal] = useState(false);
  const [importing, setImporting] = useState(false);
  const [selectedAccounts, setSelectedAccounts] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [userSearch, setUserSearch] = useState("");
  const [accountSearch, setAccountSearch] = useState("");
  const [page, setPage] = useState(1);

  const adAccountsQuery = useQuery({
    queryKey: ["admin", "ad-accounts", "list", user?.uid || ""],
    queryFn: async () => {
      const { ok, data } = await adminJson("/api/admin/ad-accounts?includeUnassigned=true", {}, user);
      if (!ok || !data.success) throw new Error(data.message || "Failed to load ad accounts");
      return data.adAccounts || [];
    },
    enabled: Boolean(user?.uid),
    staleTime: 30 * 1000,
    gcTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const adAccounts = adAccountsQuery.data ?? EMPTY_ARRAY;

  const metaAccountsQuery = useQuery({
    queryKey: ["admin", "meta-accounts", user?.uid || ""],
    queryFn: async () => {
      const { ok, data } = await adminJson("/api/admin/meta-api/sync?type=meta-accounts", {}, user);
      if (ok && data.success) return data.accounts || [];
      return [];
    },
    enabled: Boolean(user?.uid) && !!importModal,
    staleTime: 30 * 1000,
  });
  const metaAccounts = metaAccountsQuery.data ?? EMPTY_ARRAY;

  const usersQuery = useQuery({
    queryKey: ["admin", "users", "options"],
    queryFn: async () => {
      // Use scope=options for minimal user list (cross-section lookup allowed for ad_accounts_update)
      const { ok, data } = await adminJson("/api/admin/users?scope=options", {}, user);
      if (ok && data.success) return data.users || [];
      return [];
    },
    enabled: !!assignModal,
    staleTime: 5 * 60 * 1000,
  });
  const users = usersQuery.data ?? EMPTY_ARRAY;
  const loading = adAccountsQuery.isLoading;
  const backgroundRefreshing = adAccountsQuery.isFetching && !adAccountsQuery.isLoading;

  const { syncing: metaSyncing, syncError: metaSyncError } = useAdAccountRealtime({
    uid: user?.uid || profile?.uid || undefined,
    queryClient,
    queryKey: ["admin", "ad-accounts", "list", user?.uid || ""],
  });

  const lastOverallSync = useMemo(() => {
    let max = 0;
    for (const a of adAccounts) {
      if (!a.lastSyncedAt) continue;
      const t = new Date(a.lastSyncedAt).getTime();
      if (t > max) max = t;
    }
    return max > 0 ? new Date(max) : null;
  }, [adAccounts]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "ad-accounts", "list"] });
  };

  const updateAccount = async (_id, updates) => {
    setSavingAccounts((prev) => ({ ...prev, [_id]: true }));
    try {
      const { ok, data } = await adminJson("/api/admin/ad-accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ _id, ...updates }),
      }, user);
      if (!ok || !data.success) {
        await Swal.fire({ icon: "error", title: "Update failed", text: data.message || "Try again." });
        return;
      }
      await Swal.fire({ icon: "success", title: "Updated", timer: 1000, showConfirmButton: false });
      invalidateAll();
    } finally {
      setSavingAccounts((prev) => { const next = { ...prev }; delete next[_id]; return next; });
    }
  };

  const deleteAccount = async (_id) => {
    const { isConfirmed } = await Swal.fire({
      title: "Delete ad account?",
      text: "This cannot be undone.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      confirmButtonText: "Delete",
    });
    if (!isConfirmed) return;
    const { ok, data } = await adminJson(`/api/admin/ad-accounts?id=${_id}`, { method: "DELETE" }, user);
    if (!ok || !data.success) {
      await Swal.fire({ icon: "error", title: "Delete failed", text: data.message || "Try again." });
      return;
    }
    await Swal.fire({ icon: "success", title: "Deleted", timer: 1000, showConfirmButton: false });
    invalidateAll();
  };

  const openAssignModal = () => {
    const unassigned = adAccounts.filter((a) => !a.uid || a.uid === "");
    if (unassigned.length === 0) {
      Swal.fire({ icon: "info", title: "No unassigned accounts", text: "All accounts are already assigned." });
      return;
    }
    setSelectedAccounts([]);
    setSelectedUser(null);
    setUserSearch("");
    setAccountSearch("");
    setAssignTab("accounts");
    setAssignModal(true);
  };

  const openAssignModalForAccount = (acc) => {
    setSelectedAccounts([acc._id]);
    setSelectedUser(null);
    setUserSearch("");
    setAccountSearch("");
    setAssignTab("user");
    setAssignModal(true);
  };

  const toggleAccountSelection = (id) => {
    setSelectedAccounts((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const selectAllUnassigned = () => {
    const unassigned = adAccounts.filter((a) => !a.uid || a.uid === "");
    setSelectedAccounts(unassigned.map((a) => a._id));
  };

  const deselectAll = () => {
    setSelectedAccounts([]);
  };

  const handleAssign = async () => {
    if (selectedAccounts.length === 0) {
      Swal.fire({ icon: "warning", title: "Select accounts", text: "Please select at least one account to assign." });
      return;
    }
    if (!selectedUser) {
      Swal.fire({ icon: "warning", title: "Select user", text: "Please select a user to assign to." });
      return;
    }

    try {
      const res = await authFetch("/api/admin/ad-accounts/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountIds: selectedAccounts, uid: selectedUser.uid, assignedBy: "admin" }),
      }, user);
      const data = await res.json();
      if (data.success) {
        await Swal.fire({
          icon: "success",
          title: `${data.assigned} account(s) assigned to ${selectedUser.displayName || selectedUser.email}`,
          timer: 1500,
          showConfirmButton: false,
        });
        setAssignModal(false);
        invalidateAll();
      } else {
        await Swal.fire({ icon: "error", title: "Assign failed", text: data.message });
      }
    } catch (err) {
      await Swal.fire({ icon: "error", title: "Error", text: err.message });
    }
  };

  const handleUnassign = async (_id, name) => {
    const { isConfirmed } = await Swal.fire({
      title: "Unassign account?",
      text: `Remove "${name}" from current user?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#135B9A",
      confirmButtonText: "Unassign",
    });
    if (!isConfirmed) return;

    const res = await authFetch(`/api/admin/ad-accounts/assign?accountId=${_id}`, { method: "DELETE" }, user);
    const result = await res.json();
    if (!res.ok || !result.success) {
      await Swal.fire({ icon: "error", title: "Unassign failed", text: result.message || "Try again." });
      return;
    }
    await Swal.fire({ icon: "success", title: "Account unassigned", timer: 1200, showConfirmButton: false });
    invalidateAll();
  };

  const handleImportFromMeta = () => {
    setImportModal(true);
  };

  const runImport = async (mode) => {
    setImporting(true);
    setImportModal(false);

    const deleteParam = mode === "all" ? "all=true" : "unassigned=true";
    const deleteRes = await authFetch(`/api/admin/ad-accounts?${deleteParam}`, { method: "DELETE" }, user);
    const deleteData = await deleteRes.json();
    if (!deleteData.success) {
      await Swal.fire({ icon: "error", title: "Failed to clear existing accounts" });
      setImporting(false);
      return;
    }

    let imported = 0;
    let errors = 0;
    const errorMessages = [];
    for (const ma of metaAccounts) {
      try {
        const res = await authFetch("/api/admin/ad-accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: ma.name,
            metaAccountId: ma.metaAccountId,
            metaAccountName: ma.name,
            currency: ma.currency,
            spendCap: ma.spendCap,
            budget: ma.spendCap ? ma.spendCap : 0,
            accountId: ma.metaAccountId,
            status: ma.accountStatus === 1 ? "active" : "paused",
            uid: "",
          }),
        });
        const data = await res.json();
        if (data.success) imported++;
        else {
          errors++;
          if (data.message) errorMessages.push(data.message);
        }
      } catch {
        errors++;
      }
    }

    const uniqueErrors = [...new Set(errorMessages)];
    await Swal.fire({
      icon: errors > 0 ? "warning" : "success",
      title: `Imported ${imported} accounts${errors > 0 ? `, ${errors} failed` : ""}`,
      text: uniqueErrors.length > 0 ? uniqueErrors.slice(0, 3).join("\n") : undefined,
      timer: errors > 0 ? 4000 : 2000,
      showConfirmButton: false,
    });
    invalidateAll();
    setImporting(false);
  };

  const handleRefresh = async () => {
    if (syncing) return;
    const now = Date.now();
    if (lastManualRefresh && now - lastManualRefresh < 60000) {
      const waitSec = Math.ceil((60000 - (now - lastManualRefresh)) / 1000);
      await Swal.fire({ icon: "info", title: `Wait ${waitSec}s before next refresh`, timer: 1500, showConfirmButton: false });
      return;
    }
    setSyncing(true);
    try {
      const res = await authFetch("/api/admin/meta-api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "fetch-accounts" }),
      }, user);
      const data = await res.json();
      if (data.success) {
        setLastManualRefresh(Date.now());
        invalidateAll();
      } else if (res.status === 429 || data.throttled || data.locked) {
        await Swal.fire({ icon: "info", title: "Sync already running", text: data.message || "Please wait a moment and try again.", timer: 2000, showConfirmButton: false });
        invalidateAll();
      } else {
        await Swal.fire({ icon: "error", title: "Refresh failed", text: data.message || "Unknown error" });
      }
    } catch (err) {
      await Swal.fire({ icon: "error", title: "Error", text: err.message });
    } finally {
      setSyncing(false);
    }
  };

  const clearAllFilters = () => {
    setSearch("");
    setStatusFilter("");
    setAssignFilter("");
    setRemainingMin("");
    setRemainingMax("");
    setMetaBalanceMin("");
    setMetaBalanceMax("");
    setTopupMin("");
    setTopupMax("");
    setTopupDateFrom("");
    setTopupDateTo("");
  };

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count++;
    if (statusFilter) count++;
    if (assignFilter) count++;
    if (remainingMin !== "" || remainingMax !== "") count++;
    if (metaBalanceMin !== "" || metaBalanceMax !== "") count++;
    if (topupMin !== "" || topupMax !== "") count++;
    if (topupDateFrom || topupDateTo) count++;
    return count;
  }, [
    search,
    statusFilter,
    assignFilter,
    remainingMin,
    remainingMax,
    metaBalanceMin,
    metaBalanceMax,
    topupMin,
    topupMax,
    topupDateFrom,
    topupDateTo,
  ]);

  const filteredUsers = useMemo(() => users.filter((u) => {
    if (!userSearch) return true;
    const q = userSearch.toLowerCase();
    return (
      u.displayName?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.uid?.toLowerCase().includes(q) ||
      u.customId?.toLowerCase().includes(q) ||
      u.groupName?.toLowerCase().includes(q) ||
      u.nicheId?.toLowerCase().includes(q)
    );
  }), [users, userSearch]);

  const unassignedAccounts = useMemo(
    () => adAccounts.filter((a) => !a.uid || a.uid === ""),
    [adAccounts]
  );

  const modalAccountsList = useMemo(() => {
    const base = [...unassignedAccounts];
    for (const id of selectedAccounts) {
      if (!base.some((a) => a._id === id)) {
        const found = adAccounts.find((a) => a._id === id);
        if (found) base.unshift(found);
      }
    }
    if (!accountSearch) return base;
    const q = accountSearch.toLowerCase();
    return base.filter((a) =>
      a.name?.toLowerCase().includes(q) ||
      a.metaAccountId?.toLowerCase().includes(q) ||
      a.accountId?.toLowerCase().includes(q)
    );
  }, [unassignedAccounts, selectedAccounts, adAccounts, accountSearch]);

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return "0.00";
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const formatTopupDate = (iso) => {
    if (!iso) return null;
    return formatDate(iso) || null;
  };

  const { remainingBounds, metaBalanceBounds, topupBounds } = useMemo(() => {
    const remainingVals = [];
    const metaVals = [];
    const topupVals = [];
    for (const a of adAccounts) {
      const remaining = a.remainingBalance ?? (Number(a.metaSpendCap || a.spendCap || 0) - Number(a.metaAmountSpent || 0));
      if (remaining != null && Number.isFinite(Number(remaining))) remainingVals.push(Number(remaining));
      if (a.metaBalance != null && Number.isFinite(Number(a.metaBalance))) metaVals.push(Number(a.metaBalance));
      const top = Number(a.topupThisMonth ?? a.currentMonthTopUp ?? 0);
      if (Number.isFinite(top)) topupVals.push(top);
    }
    return {
      remainingBounds: computeRangeBounds(remainingVals, 1000),
      metaBalanceBounds: computeRangeBounds(metaVals, 500),
      topupBounds: computeRangeBounds(topupVals, 1000),
    };
  }, [adAccounts]);

  const filtered = useMemo(() => {
    const remMin = parseOptionalNumber(remainingMin);
    const remMax = parseOptionalNumber(remainingMax);
    const metaMin = parseOptionalNumber(metaBalanceMin);
    const metaMax = parseOptionalNumber(metaBalanceMax);
    const topMin = parseOptionalNumber(topupMin);
    const topMax = parseOptionalNumber(topupMax);
    const fromTime = topupDateFrom ? new Date(`${topupDateFrom}T00:00:00`).getTime() : null;
    const toTime = topupDateTo ? new Date(`${topupDateTo}T23:59:59.999`).getTime() : null;

    return adAccounts.filter((a) => {
      if (search) {
        const q = search.toLowerCase().trim();
        const matches =
          a.name?.toLowerCase().includes(q) ||
          a.accountId?.toLowerCase().includes(q) ||
          a.metaAccountId?.toLowerCase().includes(q) ||
          a.email?.toLowerCase().includes(q) ||
          a.uid?.toLowerCase().includes(q) ||
          a.userDisplayName?.toLowerCase().includes(q) ||
          a.userNicheId?.toLowerCase().includes(q) ||
          a.userCustomId?.toLowerCase().includes(q) ||
          a.userGroupName?.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (statusFilter && a.status !== statusFilter) return false;
      if (assignFilter === "assigned" && !a.uid) return false;
      if (assignFilter === "unassigned" && a.uid) return false;

      if (remMin !== null || remMax !== null) {
        const remaining = a.remainingBalance ?? (Number(a.metaSpendCap || a.spendCap || 0) - Number(a.metaAmountSpent || 0));
        if (remaining == null || !Number.isFinite(Number(remaining))) return false;
        const rNum = Number(remaining);
        if (remMin !== null && rNum < remMin) return false;
        if (remMax !== null && rNum > remMax) return false;
      }

      if (metaMin !== null || metaMax !== null) {
        if (a.metaBalance == null) return false;
        const mNum = Number(a.metaBalance);
        if (!Number.isFinite(mNum)) return false;
        if (metaMin !== null && mNum < metaMin) return false;
        if (metaMax !== null && mNum > metaMax) return false;
      }

      if (topMin !== null || topMax !== null) {
        const tNum = Number(a.topupThisMonth ?? a.currentMonthTopUp ?? 0);
        if (!Number.isFinite(tNum)) return false;
        if (topMin !== null && tNum < topMin) return false;
        if (topMax !== null && tNum > topMax) return false;
      }

      if (fromTime !== null || toTime !== null) {
        if (!a.lastTopupDate) return false;
        const dTime = new Date(a.lastTopupDate).getTime();
        if (!Number.isFinite(dTime)) return false;
        if (fromTime !== null && dTime < fromTime) return false;
        if (toTime !== null && dTime > toTime) return false;
      }

      return true;
    });
  }, [
    adAccounts,
    search,
    statusFilter,
    assignFilter,
    remainingMin,
    remainingMax,
    metaBalanceMin,
    metaBalanceMax,
    topupMin,
    topupMax,
    topupDateFrom,
    topupDateTo,
  ]);

  useEffect(() => {
    setPage(1);
  }, [
    search,
    statusFilter,
    assignFilter,
    remainingMin,
    remainingMax,
    metaBalanceMin,
    metaBalanceMax,
    topupMin,
    topupMax,
    topupDateFrom,
    topupDateTo,
  ]);

  useEffect(() => {
    if (assignModal) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [assignModal]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const paginatedAccounts = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const startItem = filtered.length === 0 ? 0 : (page - 1) * ITEMS_PER_PAGE + 1;
  const endItem = Math.min(page * ITEMS_PER_PAGE, filtered.length);

  const { totalBudget, totalSpent, assignedCount } = useMemo(() => {
    let budget = 0;
    let spent = 0;
    let assigned = 0;
    for (const a of adAccounts) {
      budget += Number(a.metaSpendCap || a.spendCap || 0);
      spent += Number(a.metaAmountSpent || 0);
      if (a.uid) assigned++;
    }
    return { totalBudget: budget, totalSpent: spent, assignedCount: assigned };
  }, [adAccounts]);

  const renderUserCell = (acc) => {
    if (!acc.uid) {
      return (
        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-500">
          Unassigned
        </span>
      );
    }
    const username = acc.userDisplayName || acc.email || EM_DASH;
    const nicheId = acc.userNicheId || acc.userCustomId || acc.userGroupName || "";
    return (
      <div className="space-y-1.5 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <User size={13} className="shrink-0 text-primary" />
          <HighlightedName name={username} className="text-xs leading-4 max-w-[180px]" />
        </div>
        <div className="flex items-center gap-1.5 min-w-0 text-xs">
          <Hash size={12} className="shrink-0 text-secondary-700" />
          <span className="text-slate-500 shrink-0">Niche ID:</span>
          {nicheId ? (
            <span className="inline-flex items-center rounded-md bg-secondary-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-secondary-700 ring-1 ring-inset ring-secondary-200 truncate max-w-[150px]" title={nicheId}>
              {nicheId}
            </span>
          ) : (
            <span className="text-slate-400 italic">{EM_DASH}</span>
          )}
        </div>
      </div>
    );
  };

  const renderActions = (acc, layout = "desktop") => {
    const adsManagerUrl = getAdsManagerUrl(acc);
    const isAssigned = Boolean(acc.uid);
    const isMobile = layout === "desktop" ? false : layout === "mobile";

    const baseBtn = isMobile
      ? "inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1"
      : "inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1";

    // Assign/Unassign requires ad_accounts_update
    const canAssignUpdate = canUpdate;
    // Delete requires ad_accounts_delete (or admin/director bypass)
    const canDeleteAccount = canDelete;

    return (
      <div className={isMobile ? "grid grid-cols-2 gap-2" : "flex flex-col items-stretch gap-1.5 min-w-[150px]"}>
        {canAssignUpdate && (
          <button
            type="button"
            onClick={() => openAssignModalForAccount(acc)}
            className={`${baseBtn} bg-primary text-white hover:bg-primary-700 focus-visible:ring-primary/40`}
            title={isAssigned ? "Reassign account to a user" : "Assign account to a user"}
          >
            <UserPlus size={13} />
            <span>Assign</span>
          </button>
        )}
        {canAssignUpdate && (
          <button
            type="button"
            onClick={() => handleUnassign(acc._id, acc.name)}
            disabled={!isAssigned}
            className={`${baseBtn} ${
              isAssigned
                ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:ring-slate-300"
                : "cursor-not-allowed bg-slate-100 text-slate-400"
            }`}
            title={isAssigned ? "Unassign account from current user" : "Account is already unassigned"}
          >
            <UserX size={13} />
            <span>Unassign</span>
          </button>
        )}
        {adsManagerUrl ? (
          <a
            href={adsManagerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`${baseBtn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:ring-primary/40`}
            title="Open this account in Meta Ads Manager"
          >
            <ExternalLink size={13} />
            <span>View Ad Manager</span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            className={`${baseBtn} cursor-not-allowed bg-slate-100 text-slate-400`}
            title="No Meta Account ID available"
          >
            <ExternalLink size={13} />
            <span>View Ad Manager</span>
          </button>
        )}
        {canDeleteAccount && (
          <button
            type="button"
            onClick={() => deleteAccount(acc._id)}
            className={`${baseBtn} bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500/40`}
            title="Delete ad account"
          >
            <Trash2 size={13} />
            <span>Delete</span>
          </button>
        )}
      </div>
    );
  };

  // Render access denied if no read permission
  if (!canRead) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <p className="text-lg font-semibold text-slate-700">Access Denied</p>
          <p className="mt-2 text-sm text-slate-500">You do not have permission to view Ad Accounts.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      {/* Page header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full bg-primary-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-primary-700">
              <Megaphone size={12} />
              Admin Portal
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Ad Account Management
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              Manage Meta ad accounts, monitor spend &amp; balances, assign users, and jump directly into Ads Manager.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
              {lastOverallSync && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">
                  <Clock size={12} />
                  Last sync: {timeAgo(lastOverallSync)}
                </span>
              )}
              {(metaSyncing || backgroundRefreshing) && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-100 px-2.5 py-1 font-medium text-primary-700">
                  <RefreshCw size={12} className="animate-spin" />
                  {metaSyncing ? "Syncing Meta data…" : "Updating…"}
                </span>
              )}
              {!metaSyncing && metaSyncError && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700">
                  <AlertTriangle size={12} />
                  Showing last successful Meta sync
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canUpdate && (
              <button
                type="button"
                onClick={handleImportFromMeta}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-primary transition hover:bg-primary-100 whitespace-nowrap"
              >
                <ExternalLink size={15} /> Import from Meta
              </button>
            )}
            {canRead && (
              <button
                type="button"
                onClick={handleRefresh}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw size={15} className={syncing ? "animate-spin" : ""} />
                {syncing ? "Refreshing…" : "Refresh"}
              </button>
            )}
            {canUpdate && (
              <button
                type="button"
                onClick={openAssignModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-700 whitespace-nowrap"
              >
                <UserPlus size={15} /> Assign Account
              </button>
            )}
          </div>
        </div>
      </div>

      {/* KPI summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm transition hover:border-primary-200 hover:shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500">Total Budget</p>
              <p className="mt-1.5 break-words text-lg sm:text-2xl font-bold text-slate-900 tabular-nums">${formatMoney(totalBudget)}</p>
              <p className="mt-1 text-[11px] text-slate-400">Combined spend cap</p>
            </div>
            <span className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary">
              <DollarSign size={18} />
            </span>
          </div>
        </article>
        <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm transition hover:border-primary-200 hover:shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500">Total Spent</p>
              <p className="mt-1.5 break-words text-lg sm:text-2xl font-bold text-slate-900 tabular-nums">${formatMoney(totalSpent)}</p>
              <p className="mt-1 text-[11px] text-slate-400">Lifetime amount spent</p>
            </div>
            <span className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary">
              <DollarSign size={18} />
            </span>
          </div>
        </article>
        <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm transition hover:border-primary-200 hover:shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500">Total Accounts</p>
              <p className="mt-1.5 break-words text-lg sm:text-2xl font-bold text-slate-900 tabular-nums">{adAccounts.length}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                <span className="font-semibold text-emerald-600">{assignedCount}</span> assigned &middot;{" "}
                <span className="font-semibold text-amber-700">{unassignedAccounts.length}</span> unassigned
              </p>
            </div>
            <span className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary">
              <Megaphone size={18} />
            </span>
          </div>
        </article>
        <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm transition hover:border-primary-200 hover:shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500">Last Sync</p>
              <p className="mt-1.5 break-words text-lg sm:text-2xl font-bold text-slate-900 tabular-nums">
                {lastOverallSync ? timeAgo(lastOverallSync) : EM_DASH}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                {lastOverallSync ? formatDateTime(lastOverallSync) : "Waiting for sync"}
              </p>
            </div>
            <span className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary">
              <Clock size={18} />
            </span>
          </div>
        </article>
      </div>

      {/* Filters card with range-based filtering */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-100 text-primary">
              <SlidersHorizontal size={14} />
            </span>
            <h2 className="text-sm font-semibold text-slate-800">Filters &amp; Range Search</h2>
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-white">
                {activeFilterCount} active
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              Showing <strong className="text-slate-800">{filtered.length}</strong> of{" "}
              <strong className="text-slate-800">{adAccounts.length}</strong> accounts
            </span>
            <button
              type="button"
              onClick={clearAllFilters}
              disabled={activeFilterCount === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
            >
              <RotateCcw size={12} />
              Reset
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Primary row */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="relative md:col-span-6">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by account name, ID, username, Niche ID, or email…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md bg-primary p-0.5 text-white hover:bg-primary-700"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <div className="md:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <select
                value={assignFilter}
                onChange={(e) => setAssignFilter(e.target.value)}
                aria-label="Filter by assignment"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">All Assignments</option>
                <option value="assigned">Assigned</option>
                <option value="unassigned">Unassigned</option>
              </select>
            </div>
          </div>

          {/* Range filters row with dual-handle sliders */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
            <DualRangeSlider
              idPrefix="remaining-balance"
              label="Remaining Balance"
              minBound={remainingBounds.min}
              maxBound={remainingBounds.max}
              step={remainingBounds.step}
              minValue={remainingMin}
              maxValue={remainingMax}
              onMinChange={setRemainingMin}
              onMaxChange={setRemainingMax}
            />

            <DualRangeSlider
              idPrefix="meta-balance"
              label="Meta Balance"
              minBound={metaBalanceBounds.min}
              maxBound={metaBalanceBounds.max}
              step={metaBalanceBounds.step}
              minValue={metaBalanceMin}
              maxValue={metaBalanceMax}
              onMinChange={setMetaBalanceMin}
              onMaxChange={setMetaBalanceMax}
            />

            <DualRangeSlider
              idPrefix="topup-month"
              label="Top-Up This Month"
              minBound={topupBounds.min}
              maxBound={topupBounds.max}
              step={topupBounds.step}
              minValue={topupMin}
              maxValue={topupMax}
              onMinChange={setTopupMin}
              onMaxChange={setTopupMax}
            />

            <div className="rounded-xl border border-slate-200/90 bg-slate-50/60 p-3 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  Last Top-Up Date
                </span>
                {(topupDateFrom || topupDateTo) && (
                  <span className="rounded-md bg-primary-100 px-1.5 py-0.5 text-[11px] font-semibold text-primary-700">
                    Active
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">From</span>
                  <input
                    type="date"
                    value={topupDateFrom}
                    onChange={(e) => setTopupDateFrom(e.target.value)}
                    aria-label="Last top-up date from"
                    className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div className="space-y-1">
                  <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">To</span>
                  <input
                    type="date"
                    value={topupDateTo}
                    onChange={(e) => setTopupDateTo(e.target.value)}
                    aria-label="Last top-up date to"
                    className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-secondary focus:outline-none focus:ring-2 focus:ring-secondary/20"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Data container */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden" aria-busy="true" aria-label="Loading ad accounts">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-500 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                  <th className="py-3.5 px-4 sm:px-5">Name / Account ID</th>
                  <th className="py-3.5 px-4 sm:px-5">Status</th>
                  <th className="py-3.5 px-4 sm:px-5">Overview</th>
                  <th className="py-3.5 px-4 sm:px-5">Meta Balance</th>
                  {canRead && <th className="py-3.5 px-4 sm:px-5">User</th>}
                  <th className="py-3.5 px-4 sm:px-5">Sync Info</th>
                  <th className="py-3.5 px-4 sm:px-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {Array.from({ length: 8 }).map((_, i) => (
                  <AccountSkeletonRow key={i} showUser={isAdmin} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : paginatedAccounts.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          {/* Mobile Card View (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {paginatedAccounts.map((acc) => {
              const remainingBalance = acc.remainingBalance;
              const lastTopupStr = formatTopupDate(acc.lastTopupDate);
              const actId = getCleanActId(acc);
              return (
                <article key={acc._id} className="p-4 space-y-3 hover:bg-slate-50/50 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <input
                        defaultValue={acc.name || ""}
                        className="w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-slate-900 transition hover:border-slate-200 focus:border-primary focus:bg-white focus:outline-none"
                        onBlur={(e) => { if (e.target.value !== acc.name) updateAccount(acc._id, { name: e.target.value }); }}
                        disabled={!canUpdate || savingAccounts[acc._id]}
                      />
                      <p className="mt-0.5 px-1.5 text-xs font-mono text-primary-700 truncate">
                        ID: {actId || EM_DASH}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {acc.metaStatus != null ? (
                        <StatusBadge status={acc.metaStatus} />
                      ) : (
                        <span className="text-xs text-slate-400 italic">No Meta data</span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-xs">
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Remaining</span>
                      <span className="mt-0.5 block font-bold text-slate-900 tabular-nums">
                        {remainingBalance == null ? "N/A" : `$${formatMoney(remainingBalance)}`}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Meta Balance</span>
                      <span className={`mt-0.5 block font-bold tabular-nums ${Number(acc.metaBalance) > 0 ? "text-emerald-600" : "text-slate-700"}`}>
                        ${formatMoney(Number(acc.metaBalance || 0))}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Top-Up This Month</span>
                      <span className="mt-0.5 block font-semibold text-emerald-600 tabular-nums">
                        ${formatMoney(Number(acc.topupThisMonth ?? acc.currentMonthTopUp ?? 0))}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Top-Up Last Month</span>
                      <span className="mt-0.5 block font-semibold text-slate-700 tabular-nums">
                        ${formatMoney(Number(acc.topupLastMonth ?? 0))}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-slate-400">Last Top-Up: </span>
                      <span className="font-medium text-slate-700" title={acc.lastTopupDate ? formatDateTime(acc.lastTopupDate) : ""}>
                        {lastTopupStr || "N/A"}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-slate-500">
                      {acc.syncStatus === "synced" ? (
                        <CheckCircle size={13} className="text-emerald-500" />
                      ) : acc.syncStatus === "error" ? (
                        <XCircle size={13} className="text-red-500" />
                      ) : (
                        <AlertTriangle size={13} className="text-amber-400" />
                      )}
                      <span>{acc.lastSyncedAt ? timeAgo(acc.lastSyncedAt) : EM_DASH}</span>
                    </div>
                  </div>

                  {canRead && (
                    <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-2.5">
                      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">User</p>
                      {renderUserCell(acc)}
                    </div>
                  )}

                  {renderActions(acc, "mobile")}
                </article>
              );
            })}
          </div>

          {/* Desktop & Tablet Table View (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4 sm:px-5">Name / Account ID</th>
                  <th className="py-3.5 px-4 sm:px-5">Account Status</th>
                  <th className="py-3.5 px-4 sm:px-5">Overview</th>
                  <th className="py-3.5 px-4 sm:px-5">Meta Balance</th>
                  {canRead && <th className="py-3.5 px-4 sm:px-5">User</th>}
                  <th className="py-3.5 px-4 sm:px-5">Sync Info</th>
                  <th className="py-3.5 px-4 sm:px-5 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedAccounts.map((acc) => {
                  const remainingBalance = acc.remainingBalance;
                  const lastTopupStr = formatTopupDate(acc.lastTopupDate);
                  const actId = getCleanActId(acc);
                  return (
                    <tr key={acc._id} className="align-top transition-colors hover:bg-slate-50/70">
                      <td className="py-4 px-4 sm:px-5 min-w-[260px] max-w-[340px]">
                        <input
                          defaultValue={acc.name || ""}
                          className="w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-slate-900 transition hover:border-slate-200 focus:border-primary focus:bg-white focus:outline-none"
                          onBlur={(e) => { if (e.target.value !== acc.name) updateAccount(acc._id, { name: e.target.value }); }}
                          disabled={!canUpdate || savingAccounts[acc._id]}
                        />
                        <div className="mt-1 px-1.5 flex items-center gap-1.5">
                          <span className="inline-flex items-center rounded-md bg-primary-100 px-2 py-0.5 font-mono text-xs font-medium text-primary-700 ring-1 ring-inset ring-primary-200">
                            ID: {actId || EM_DASH}
                          </span>
                        </div>
                      </td>
                      <td className="py-4 px-4 sm:px-5 whitespace-nowrap">
                        {acc.metaStatus != null ? (
                          <StatusBadge status={acc.metaStatus} />
                        ) : (
                          <span className="text-xs text-slate-400 italic">No Meta data</span>
                        )}
                      </td>
                      <td className="py-4 px-4 sm:px-5 min-w-[220px]">
                        <dl className="space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-4">
                            <dt className="text-slate-500">Remaining Balance</dt>
                            <dd className="font-semibold text-slate-900 tabular-nums">
                              {remainingBalance == null ? "N/A" : `$${formatMoney(remainingBalance)}`}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <dt className="text-slate-500">Top-Up This Month</dt>
                            <dd className="font-semibold text-emerald-600 tabular-nums">
                              ${formatMoney(Number(acc.topupThisMonth ?? acc.currentMonthTopUp ?? 0))}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <dt className="text-slate-500">Top-Up Last Month</dt>
                            <dd className="font-semibold text-slate-700 tabular-nums">
                              ${formatMoney(Number(acc.topupLastMonth ?? 0))}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <dt className="text-slate-500">Last Top-Up Date</dt>
                            <dd>
                              {lastTopupStr != null ? (
                                <span className="font-medium text-slate-700" title={acc.lastTopupDate ? formatDateTime(acc.lastTopupDate) : ""}>
                                  {lastTopupStr}
                                </span>
                              ) : (
                                <span className="text-slate-400 italic">N/A</span>
                              )}
                            </dd>
                          </div>
                        </dl>
                      </td>
                      <td className="py-4 px-4 sm:px-5 whitespace-nowrap">
                        <span className={`inline-flex items-center rounded-lg px-2.5 py-1 text-sm font-bold tabular-nums ${Number(acc.metaBalance) > 0 ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-700"}`}>
                          ${formatMoney(Number(acc.metaBalance || 0))}
                        </span>
                      </td>
                      {canRead && (
                        <td className="py-4 px-4 sm:px-5 min-w-[200px]">
                          {renderUserCell(acc)}
                        </td>
                      )}
                      <td className="py-4 px-4 sm:px-5 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 border border-slate-200/80">
                          {acc.syncStatus === "synced" ? (
                            <CheckCircle size={14} className="text-emerald-500" />
                          ) : acc.syncStatus === "error" ? (
                            <XCircle size={14} className="text-red-500" />
                          ) : (
                            <AlertTriangle size={14} className="text-amber-400" />
                          )}
                          <span className="text-xs font-medium text-slate-600" title={acc.lastSyncedAt ? formatDateTime(acc.lastSyncedAt) : ""}>
                            {acc.lastSyncedAt ? timeAgo(acc.lastSyncedAt) : EM_DASH}
                          </span>
                        </div>
                      </td>
                      <td className="py-4 px-4 sm:px-5">
                        {renderActions(acc, "desktop")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination footer */}
          <div className="border-t border-slate-100 bg-slate-50/70 px-4 sm:px-5 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-slate-600 tabular-nums">
                Showing <span className="font-semibold text-slate-900">{startItem}–{endItem}</span> of{" "}
                <span className="font-semibold text-slate-900">{filtered.length}</span> &middot; Page{" "}
                <span className="font-semibold text-slate-900">{page}</span> of{" "}
                <span className="font-semibold text-slate-900">{totalPages}</span>
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  aria-label="Previous page"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs sm:text-sm font-semibold text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:bg-primary-200 disabled:text-slate-600"
                >
                  <ChevronLeft size={15} />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  aria-label="Next page"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs sm:text-sm font-semibold text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:bg-primary-200 disabled:text-slate-600"
                >
                  <span>Next</span>
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : adAccountsQuery.isError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Failed to load ad accounts</p>
            <p className="mt-0.5 text-xs sm:text-sm text-red-600">{adAccountsQuery.error?.message || "Unknown error"}</p>
          </div>
          <button
            type="button"
            onClick={() => adAccountsQuery.refetch()}
            className="shrink-0 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white transition hover:bg-primary-700"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-10 text-center">
          <Megaphone size={48} className="mx-auto text-slate-300 mb-3" />
          <p className="text-slate-700 font-semibold">No ad accounts found</p>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            {activeFilterCount > 0
              ? "Try adjusting or resetting your search and range filters."
              : "Import accounts from Meta or sync to see them here."}
          </p>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-700"
            >
              <RotateCcw size={14} /> Clear All Filters
            </button>
          )}
        </div>
      )}

      {/* Import Modal */}
      {importModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Import from Meta</h2>
                <p className="text-sm text-slate-500 mt-1">
                  {metaAccountsQuery.isLoading
                    ? "Loading accounts from Meta…"
                    : `Choose how to replace existing ad accounts with ${metaAccounts.length} accounts from Meta.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModal(false)}
                disabled={importing}
                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
                aria-label="Close import modal"
              >
                <X size={16} />
              </button>
            </div>
            <div className="px-6 py-5 space-y-3">
              {metaAccountsQuery.isLoading ? (
                <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading Meta accounts">
                  <div className="h-20 rounded-xl bg-slate-100" />
                  <div className="h-20 rounded-xl bg-slate-100" />
                </div>
              ) : metaAccounts.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-4">
                  No Meta accounts found. Fetch accounts from Meta BM first (Meta API Settings).
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => runImport("all")}
                    disabled={importing}
                    className="w-full text-left border border-red-200 bg-red-50/70 hover:bg-red-50 rounded-xl p-4 transition disabled:opacity-50"
                  >
                    <p className="text-sm font-semibold text-red-700">Replace All</p>
                    <p className="text-xs text-red-600 mt-1">
                      Warning: Choosing Replace All will replace all existing ad accounts, including those that are currently assigned to users. This may cause assigned ad accounts to be removed or lose their assignments.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => runImport("unassigned")}
                    disabled={importing}
                    className="w-full text-left border border-primary-200 bg-primary-100/60 hover:bg-primary-100 rounded-xl p-4 transition disabled:opacity-50"
                  >
                    <p className="text-sm font-semibold text-emerald-700">Replace but Not Assigned</p>
                    <p className="text-xs text-emerald-600 mt-1">
                      Replaces only the ad accounts that are not assigned to any user. All currently assigned ad accounts will remain intact.
                    </p>
                  </button>
                </>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setImportModal(false)}
                disabled={importing}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Modal */}
      {assignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Assign Ad Accounts</h2>
                <p className="text-sm text-slate-500 mt-0.5">Select accounts and choose a user to assign them to</p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModal(false)}
                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                aria-label="Close assign modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex border-b border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setAssignTab("accounts")}
                  className={`flex-1 px-4 py-3 text-sm font-semibold text-center transition ${
                    assignTab === "accounts"
                      ? "text-primary border-b-2 border-primary bg-primary-100/60"
                      : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                  }`}
                >
                  Select Accounts ({selectedAccounts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAssignTab("user")}
                  className={`flex-1 px-4 py-3 text-sm font-semibold text-center transition ${
                    assignTab === "user"
                      ? "text-primary border-b-2 border-primary bg-primary-100/60"
                      : "text-slate-500 hover:text-slate-800 hover:bg-slate-50"
                  }`}
                >
                  Select User {selectedUser ? "✓" : ""}
                </button>
              </div>

              {assignTab === "accounts" ? (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="p-4 border-b border-slate-100 space-y-3 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-700">
                        Select Accounts{" "}
                        <span className="ml-1 text-xs text-slate-400 font-normal">
                          {unassignedAccounts.length} unassigned
                        </span>
                      </h3>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={selectAllUnassigned}
                          className="rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-white hover:bg-primary-700 transition"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onClick={deselectAll}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search accounts by name or ID…"
                        value={accountSearch}
                        onChange={(e) => setAccountSearch(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto min-h-0">
                    {modalAccountsList.length > 0 ? (
                      <div className="divide-y divide-slate-100">
                        {modalAccountsList.map((acc) => {
                          const isSelected = selectedAccounts.includes(acc._id);
                          return (
                            <label
                              key={acc._id}
                              className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition ${
                                isSelected ? "bg-primary-100/70" : "hover:bg-slate-50"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleAccountSelection(acc._id)}
                                className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-slate-900 truncate">{acc.name}</p>
                                <p className="text-xs text-slate-400 font-mono truncate">
                                  ID: {getCleanActId(acc)}
                                  {acc.uid ? ` · Currently assigned` : ""}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                                  ${formatMoney(Number(acc.metaSpendCap || acc.spendCap || 0))}
                                </p>
                                <p className="text-xs text-slate-400">{acc.currency || "USD"}</p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-8 text-center">
                        <Megaphone size={32} className="mx-auto text-slate-300 mb-2" />
                        <p className="text-sm text-slate-500">No unassigned accounts</p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="p-4 border-b border-slate-100 shrink-0">
                    <h3 className="text-sm font-semibold text-slate-700 mb-3">Select User</h3>
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search by username, Niche ID, email, or UID…"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                      />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto min-h-0">
                    {filteredUsers.length > 0 ? (
                      filteredUsers.map((u) => {
                        const isSelected = selectedUser?.uid === u.uid;
                        const nicheId = u.nicheId || u.customId || u.groupName || "";
                        return (
                          <button
                            type="button"
                            key={u.uid}
                            onClick={() => setSelectedUser(u)}
                            className={`w-full flex items-center gap-3 px-4 py-3 text-left text-sm hover:bg-slate-50 transition ${
                              isSelected ? "bg-primary-100/70 border-l-4 border-primary" : ""
                            }`}
                          >
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                isSelected ? "bg-primary text-white" : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              {(u.displayName || u.email || "U").charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0 flex-1">
                              <HighlightedName name={u.displayName || "Unnamed User"} className="text-[13px] leading-5 max-w-full" />
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                <span className="truncate">{u.email}</span>
                                {nicheId && (
                                  <span className="inline-flex items-center rounded bg-secondary-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-secondary-700 ring-1 ring-inset ring-secondary-200">
                                    {nicheId}
                                  </span>
                                )}
                              </div>
                            </div>
                            {isSelected && <CheckCircle size={18} className="text-primary shrink-0" />}
                          </button>
                        );
                      })
                    ) : (
                      <p className="p-6 text-sm text-slate-400 text-center">No users found</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-slate-50/60">
              <div className="text-sm text-slate-600">
                {selectedAccounts.length > 0 ? (
                  <span>
                    <span className="font-semibold text-slate-900">{selectedAccounts.length}</span> account(s) selected{" "}
                    {selectedUser && (
                      <span>
                        &rarr;{" "}
                        <HighlightedName
                          name={selectedUser.displayName || selectedUser.email}
                          className="text-[11px] leading-4 align-middle"
                        />
                      </span>
                    )}
                  </span>
                ) : (
                  <span>Select accounts and a user to assign</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAssignModal(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAssign}
                  disabled={selectedAccounts.length === 0 || !selectedUser}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:bg-primary-200 disabled:text-slate-600"
                >
                  <UserPlus size={16} /> Assign to User
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
