"use client";

/* eslint-disable react-hooks/set-state-in-effect */
// Data-loading effects follow the same pattern as the existing dashboard
// pages: loading flags are set synchronously, then resolved asynchronously.

import { useEffect, useState, useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import { Megaphone, RefreshCw, UserPlus, UserX, ExternalLink, CheckCircle, XCircle, AlertTriangle, Search, X, ChevronDown, ChevronLeft, ChevronRight, Clock, DollarSign } from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useAdmin } from "../components/AdminProvider";
import { hasPermission, ROLES } from "@/lib/permissions";
import { authFetch } from "@/lib/authFetch";
import Pagination from "@/app/Component/Pagination";
import useAdAccountRealtime from "@/app/Component/Hooks/useAdAccountRealtime";
import { formatDate, formatDateTime } from "@/lib/dateFormat";
import { HighlightedName, HighlightedGroupNo } from "@/app/Component/UserIdentity";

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
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${isActive ? "bg-emerald-50 text-emerald-700" : isDisabled ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
      {label}
    </span>
  );
}

function AccountSkeletonRow() {
  return (
    <tr className="animate-pulse">
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-3 w-40 bg-slate-200 rounded" /><div className="h-3 w-28 bg-slate-100 rounded mt-1.5" /></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-5 w-16 rounded-full bg-slate-200" /></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="space-y-1.5"><div className="h-3 w-56 bg-slate-200 rounded" /><div className="h-3 w-56 bg-slate-200 rounded" /><div className="h-3 w-52 bg-slate-100 rounded" /><div className="h-3 w-48 bg-slate-100 rounded" /></div></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-4 w-20 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-4 w-20 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-4 w-20 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-4 w-24 bg-slate-100 rounded" /></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-7 w-20 rounded-lg bg-slate-100" /></td>
    </tr>
  );
}

export default function AdminAdAccountsPage() {
  const { user } = useAuth();
  const { profile } = useAdmin();
  const role = profile?.role || "customer";
  const isAdmin = role === ROLES.ADMIN;
  const canManage = hasPermission(role, "manage_ad_accounts");
  const canAssign = hasPermission(role, "assign_ad_accounts");
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [balanceFilter, setBalanceFilter] = useState("");
  const [metaBalanceFilter, setMetaBalanceFilter] = useState("");
  const [assignFilter, setAssignFilter] = useState("");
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
      const res = await authFetch("/api/admin/ad-accounts?includeUnassigned=true", {}, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load ad accounts");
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
      const res = await authFetch("/api/admin/meta-api/sync?type=meta-accounts", {}, user);
      const data = await res.json();
      if (data.success) return data.accounts || [];
      return [];
    },
    enabled: Boolean(user?.uid) && !!importModal,
    staleTime: 30 * 1000,
  });
  const metaAccounts = metaAccountsQuery.data ?? EMPTY_ARRAY;

  const usersQuery = useQuery({
    queryKey: ["admin", "users"],
    queryFn: async () => {
      const res = await fetch("/api/admin/users?limit=1000");
      const data = await res.json();
      if (data.success) return data.users || [];
      return [];
    },
    enabled: !!assignModal,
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
      const res = await authFetch("/api/admin/ad-accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ _id, ...updates }),
      }, user);
      const result = await res.json();
      if (!res.ok || !result.success) {
        await Swal.fire({ icon: "error", title: "Update failed", text: result.message || "Try again." });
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
    const res = await authFetch(`/api/admin/ad-accounts?id=${_id}`, { method: "DELETE" }, user);
    const result = await res.json();
    if (!res.ok || !result.success) {
      await Swal.fire({ icon: "error", title: "Delete failed", text: result.message || "Try again." });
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

  const handleTopUp = async (acc) => {
    const { value: amount } = await Swal.fire({
      title: `Top-Up ${acc.name || `ID: ${(acc.metaAccountId || acc.accountId || "").replace(/^act_/, "")}`}`,
      input: "number",
      inputLabel: "Amount (USD)",
      inputPlaceholder: "Enter amount",
      showCancelButton: true,
      confirmButtonText: "Top Up",
      confirmButtonColor: "#E05305",
      inputValidator: (v) => (!v || Number(v) <= 0 ? "Enter a positive amount" : null),
    });
    if (!amount) return;
    const idempotencyKey = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      const res = await authFetch("/api/admin/ad-accounts/top-up", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: acc._id,
          amount: Number(amount),
          idempotencyKey,
        }),
      }, user);
      const data = await res.json();
      if (data.success) {
        await Swal.fire({ icon: "success", title: "Top-up successful", timer: 1500, showConfirmButton: false });
        invalidateAll();
      } else {
        await Swal.fire({ icon: "error", title: "Top-up failed", text: data.message });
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
      confirmButtonColor: "#dc2626",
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

  const filteredUsers = useMemo(() => users.filter((u) => {
    if (!userSearch) return true;
    const q = userSearch.toLowerCase();
    return u.displayName?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q) || u.uid?.toLowerCase().includes(q);
  }), [users, userSearch]);

  const unassignedAccounts = useMemo(
    () => adAccounts.filter((a) => !a.uid || a.uid === ""),
    [adAccounts]
  );

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return "0.00";
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const formatMoneyNullable = (val) => {
    if (val === null || val === undefined) return null;
    const n = Number(val);
    if (!Number.isFinite(n)) return null;
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const formatTopupDate = (iso) => {
    if (!iso) return null;
    return formatDate(iso) || null;
  };

  const filtered = useMemo(() => adAccounts.filter((a) => {
    if (search) {
      const q = search.toLowerCase();
      if (!a.name?.toLowerCase().includes(q) && !a.accountId?.toLowerCase().includes(q) && !a.email?.toLowerCase().includes(q) && !a.uid?.toLowerCase().includes(q)) return false;
    }
    if (statusFilter && a.status !== statusFilter) return false;
    if (assignFilter === "assigned" && !a.uid) return false;
    if (assignFilter === "unassigned" && a.uid) return false;
    if (balanceFilter) {
      const remaining = a.remainingBalance ?? (Number(a.metaSpendCap || a.spendCap || 0) - Number(a.metaAmountSpent || 0));
      if (remaining == null) return false;
      if (balanceFilter === "under10" && remaining >= 10) return false;
      if (balanceFilter === "20-30" && (remaining < 20 || remaining > 30)) return false;
      if (balanceFilter === "50-60" && (remaining < 50 || remaining > 60)) return false;
      if (balanceFilter === "above100" && remaining <= 100) return false;
    }
    if (metaBalanceFilter) {
      if (a.metaBalance == null) return false;
      const metaBal = Number(a.metaBalance);
      if (metaBalanceFilter === "50-100" && (metaBal < 50 || metaBal > 100)) return false;
      if (metaBalanceFilter === "100-200" && (metaBal < 100 || metaBal > 200)) return false;
      if (metaBalanceFilter === "200-300" && (metaBal < 200 || metaBal > 300)) return false;
      if (metaBalanceFilter === "above300" && metaBal <= 300) return false;
    }
    return true;
  }), [adAccounts, search, statusFilter, assignFilter, balanceFilter, metaBalanceFilter]);

  useEffect(() => { setPage(1); }, [search, statusFilter, balanceFilter, metaBalanceFilter, assignFilter]);

  useEffect(() => {
    if (assignModal) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [assignModal]);

  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const paginatedAccounts = filtered.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const { totalBudget, totalSpent } = useMemo(() => {
    let budget = 0;
    let spent = 0;
    for (const a of adAccounts) {
      budget += Number(a.metaSpendCap || a.spendCap || 0);
      spent += Number(a.metaAmountSpent || 0);
    }
    return { totalBudget: budget, totalSpent: spent };
  }, [adAccounts]);

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Ad Account Management</h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {adAccounts.length} total accounts &middot; ${formatMoney(totalBudget)} total budget &middot; ${formatMoney(totalSpent)} total spent
          </p>
          <div className="flex items-center gap-1 mt-2 sm:mt-0">
            {metaSyncing && <span className="text-xs text-blue-600">Syncing Meta data...</span>}
            {!metaSyncing && metaSyncError && <span className="text-xs text-amber-700">Showing the last successful Meta sync.</span>}
          </div>
          {lastOverallSync && (
            <p className="text-xs text-slate-400 flex items-center gap-1 mt-1 sm:mt-0">
              <Clock size={12} /> Last sync: {timeAgo(lastOverallSync)}
              {backgroundRefreshing && <span className="text-blue-500 font-medium">· Updating…</span>}
            </p>
          )}
          {!lastOverallSync && backgroundRefreshing && (
            <p className="text-xs text-blue-500 font-medium mt-1 sm:mt-0">Updating…</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {canManage && (
            <button onClick={handleImportFromMeta} className="border border-slate-200 text-slate-700 rounded-lg px-3 py-2 text-sm font-medium hover:bg-slate-50 transition flex items-center gap-1.5 whitespace-nowrap">
              <ExternalLink size={15} /> Import from Meta
            </button>
          )}
          {canManage && (
            <button onClick={handleRefresh} disabled={syncing} className="border border-slate-200 text-slate-700 rounded-lg px-3 py-2 text-sm font-medium hover:bg-slate-50 transition disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap">
              <RefreshCw size={15} className={syncing ? "animate-spin" : ""} />
              {syncing ? "Refreshing..." : "Refresh"}
            </button>
          )}
          {canAssign && (
            <button onClick={openAssignModal} className="bg-[#E05305] text-white rounded-lg px-3 py-2 text-sm font-medium hover:bg-[#c84a04] transition flex items-center gap-1.5 whitespace-nowrap">
              <UserPlus size={15} /> Assign Account
            </button>
          )}
        </div>
      </div>

      {/* KPI summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <article className="min-w-0 rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-[13px] lg:text-sm font-semibold uppercase tracking-wider text-slate-500">Total Budget</p>
              <p className="mt-1 break-words text-base sm:text-xl lg:text-2xl font-bold text-slate-900 tabular-nums">${formatMoney(totalBudget)}</p>
            </div>
            <span className="flex h-7 w-7 sm:h-9 sm:w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <DollarSign size={18} className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7" />
            </span>
          </div>
        </article>
        <article className="min-w-0 rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-[13px] lg:text-sm font-semibold uppercase tracking-wider text-slate-500">Total Spent</p>
              <p className="mt-1 break-words text-base sm:text-xl lg:text-2xl font-bold text-slate-900 tabular-nums">${formatMoney(totalSpent)}</p>
            </div>
            <span className="flex h-7 w-7 sm:h-9 sm:w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <DollarSign size={18} className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7" />
            </span>
          </div>
        </article>
        <article className="min-w-0 rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-[13px] lg:text-sm font-semibold uppercase tracking-wider text-slate-500">Total Accounts</p>
              <p className="mt-1 break-words text-base sm:text-xl lg:text-2xl font-bold text-slate-900 tabular-nums">{adAccounts.length}</p>
            </div>
            <span className="flex h-7 w-7 sm:h-9 sm:w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-600">
              <Megaphone size={18} className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7" />
            </span>
          </div>
        </article>
        <article className="min-w-0 rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] sm:text-[13px] lg:text-sm font-semibold uppercase tracking-wider text-slate-500">Last Sync</p>
              <p className="mt-1 break-words text-base sm:text-xl lg:text-2xl font-bold text-slate-900 tabular-nums">{lastOverallSync ? timeAgo(lastOverallSync) : EM_DASH}</p>
            </div>
            <span className="flex h-7 w-7 sm:h-9 sm:w-9 lg:h-10 lg:w-10 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-600">
              <Clock size={18} className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7" />
            </span>
          </div>
        </article>
      </div>

      {/* Filter bar — wrapping on mobile, horizontal row at sm+ */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="border-b border-slate-100 px-3 sm:px-4 py-2.5 sm:py-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
            <div className="relative flex-1 min-w-0">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by name, account ID, email, or UID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full border border-slate-200 rounded-lg pl-8 pr-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 w-full sm:w-auto">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white flex-1 sm:w-auto focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="disabled">Disabled</option>
              </select>
              <select
                value={balanceFilter}
                onChange={(e) => setBalanceFilter(e.target.value)}
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white flex-1 sm:w-auto focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              >
                <option value="">All Remaining Balances</option>
                <option value="under10">Under $10</option>
                <option value="20-30">$20 – $30</option>
                <option value="50-60">$50 – $60</option>
                <option value="above100">Above $100</option>
              </select>
              <select
                value={metaBalanceFilter}
                onChange={(e) => setMetaBalanceFilter(e.target.value)}
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white flex-1 sm:w-auto focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              >
                <option value="">All Meta Balances</option>
                <option value="50-100">$50 – $100</option>
                <option value="100-200">$100 – $200</option>
                <option value="200-300">$200 – $300</option>
                <option value="above300">Above $300</option>
              </select>
              <select
                value={assignFilter}
                onChange={(e) => setAssignFilter(e.target.value)}
                className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white flex-1 sm:w-auto focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              >
                <option value="">All Assignments</option>
                <option value="assigned">Assigned</option>
                <option value="unassigned">Unassigned</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden" aria-busy="true" aria-label="Loading ad accounts">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                  <th className="py-3 px-4 sm:px-5">Name / Account ID</th>
                  <th className="py-3 px-4 sm:px-5">Account Status</th>
                  <th className="py-3 px-4 sm:px-5">Overview</th>
                  <th className="py-3 px-4 sm:px-5">Prepaid Balance</th>
                  <th className="py-3 px-4 sm:px-5">Meta Balance</th>
                  {isAdmin && <th className="py-3 px-4 sm:px-5">User</th>}
                  <th className="py-3 px-4 sm:px-5">Sync Info</th>
                  <th className="py-3 px-4 sm:px-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {Array.from({ length: 8 }).map((_, i) => (
                  <AccountSkeletonRow key={i} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : paginatedAccounts.length ? (
        <>
          {/* Mobile Compact Card View (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {paginatedAccounts.map((acc) => {
              const remainingBalance = acc.remainingBalance;
              const prepaidStr = formatMoneyNullable(acc.prepaidBalance);
              const lastTopupStr = formatTopupDate(acc.lastTopupDate);
              return (
                <article
                  key={acc._id}
                  className="p-3.5 space-y-2.5 cursor-pointer transition-colors hover:bg-slate-50/50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <input
                        defaultValue={acc.name || ""}
                        className="border border-transparent hover:border-slate-200 focus:border-blue-400 rounded px-1.5 py-0.5 text-sm font-medium w-full bg-transparent focus:bg-white transition"
                        onBlur={(e) => { if (e.target.value !== acc.name) updateAccount(acc._id, { name: e.target.value }); }}
                        disabled={!canManage}
                      />
                      <p className="text-xs font-mono text-blue-600 mt-0.5 truncate">
                        ID: {(acc.metaAccountId || acc.accountId || "").replace(/^act_/, "")}
                      </p>
                    </div>
                    {acc.metaStatus != null ? <StatusBadge status={acc.metaStatus} /> : <span className="text-xs text-slate-400 italic">No Meta data</span>}
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Remaining</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        {remainingBalance == null ? "N/A" : `$${formatMoney(remainingBalance)}`}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Prepaid</span>
                      <span className="font-semibold text-emerald-600 tabular-nums">
                        {prepaidStr != null ? `$${prepaidStr}` : "N/A"}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Meta Balance</span>
                      <span className={`font-medium tabular-nums ${Number(acc.metaBalance) > 0 ? "text-emerald-600" : "text-slate-600"}`}>
                        ${formatMoney(Number(acc.metaBalance || 0))}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Top-Up This Month</span>
                      <span className="font-medium text-emerald-600 tabular-nums truncate max-w-[90px]">
                        ${formatMoney(Number(acc.topupThisMonth ?? acc.currentMonthTopUp ?? 0))}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Top-Up Last Month</span>
                      <span className="font-medium text-slate-700 tabular-nums truncate max-w-[90px]">
                        ${formatMoney(Number(acc.topupLastMonth ?? 0))}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start justify-between gap-3 mt-2">
                    <div className="min-w-0 flex-1">
                      {lastTopupStr != null ? (
                        <>
                          <p className="block text-[10px] text-slate-400 uppercase tracking-wide">Last Topup Date</p>
                          <p className="text-[11px] text-slate-600 truncate max-w-[120px]" title={acc.lastTopupDate ? formatDateTime(acc.lastTopupDate) : ""}>
                            {lastTopupStr}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="block text-[10px] text-slate-400 uppercase tracking-wide">Last Topup Date</p>
                          <p className="text-[11px] text-slate-400 italic truncate">N/A</p>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {acc.syncStatus === "synced" ? <CheckCircle size={12} className="text-emerald-500" /> : acc.syncStatus === "error" ? <XCircle size={12} className="text-red-500" /> : <AlertTriangle size={12} className="text-amber-400" />}
                      <span className="text-[10px] text-slate-500">{acc.lastSyncedAt ? timeAgo(acc.lastSyncedAt) : EM_DASH}</span>
                    </div>
                  </div>
                  {isAdmin && (
                    <div className="flex items-start justify-between gap-3 mt-2">
                      <div className="min-w-0 flex-1">
                        <p className="block text-[10px] text-slate-400 uppercase tracking-wide">User</p>
                        {acc.uid ? (
                          <>
                            <p className="text-[11px] text-slate-900 truncate max-w-[140px]">{acc.email || "—"}</p>
                            <p className="text-[10px] text-slate-400 font-mono truncate">{acc.uid?.slice(0, 14)}...</p>
                          </>
                        ) : (
                          <p className="text-[11px] text-slate-400 italic truncate">Unassigned</p>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 mt-1.5">
                    {canManage && (
                      <button
                        onClick={() => handleTopUp(acc)}
                        className="flex-1 min-h-[36px] items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-600 transition hover:bg-emerald-100"
                        title="Top-Up"
                      >
                        <DollarSign size={12} className="mr-1" /> Top-Up
                      </button>
                    )}
                    {acc.uid && canAssign ? (
                      <button
                        onClick={() => handleUnassign(acc._id, acc.name)}
                        className="shrink-0 min-h-[36px] items-center justify-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] font-semibold text-amber-600 transition hover:bg-amber-100"
                        title="Unassign"
                      >
                        <UserX size={12} />
                      </button>
                    ) : null}
                    {isAdmin ? (
                      <button
                        onClick={() => deleteAccount(acc._id)}
                        className="shrink-0 min-h-[36px] items-center justify-center rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[10px] font-semibold text-red-600 transition hover:bg-red-100"
                        title="Delete"
                      >
                        <X size={12} />
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Tablet & Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-xs sm:text-sm text-left">
              <thead>
                <tr className="bg-slate-50 text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                  <th className="py-3 px-4 sm:px-5">Name / Account ID</th>
                  <th className="py-3 px-4 sm:px-5">Account Status</th>
                  <th className="py-3 px-4 sm:px-5">Overview</th>
                  <th className="py-3 px-4 sm:px-5">Prepaid Balance</th>
                  <th className="py-3 px-4 sm:px-5">Meta Balance</th>
                  {isAdmin && <th className="py-3 px-4 sm:px-5">User</th>}
                  <th className="py-3 px-4 sm:px-5">Sync Info</th>
                  <th className="py-3 px-4 sm:px-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedAccounts.map((acc) => {
                  const remainingBalance = acc.remainingBalance;
                  const prepaidStr = formatMoneyNullable(acc.prepaidBalance);
                  const lastTopupStr = formatTopupDate(acc.lastTopupDate);
                  return (
                    <tr key={acc._id} className="hover:bg-slate-50/40">
                      <td className="py-3 px-4 sm:px-5 min-w-[330px] whitespace-nowrap">
                        <input
                          defaultValue={acc.name || ""}
                          className="border border-transparent hover:border-slate-200 focus:border-blue-400 rounded px-1.5 py-0.5 text-sm font-medium w-full bg-transparent focus:bg-white transition"
                          onBlur={(e) => { if (e.target.value !== acc.name) updateAccount(acc._id, { name: e.target.value }); }}
                          disabled={!canManage}
                        />
                        <p className="text-xs font-mono text-blue-600 mt-0.5 truncate">
                          ID: {(acc.metaAccountId || acc.accountId || "").replace(/^act_/, "")}
                        </p>
                      </td>
                      <td className="py-3 px-4 sm:px-5">
                        {acc.metaStatus != null ? (
                          <StatusBadge status={acc.metaStatus} />
                        ) : (
                          <span className="text-xs text-slate-400 italic">No Meta data</span>
                        )}
                      </td>
                      <td className="py-3 px-4 sm:px-5 min-w-[200px]">
                        <div className="text-xs space-y-1">
                          <div>
                            <span className="text-slate-500">Remaining Balance: </span>
                            <span className="font-semibold text-slate-800">
                              {remainingBalance == null ? "N/A" : `$${formatMoney(remainingBalance)}`}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Top-Up This Month: </span>
                            <span className="font-semibold text-emerald-600">
                              ${formatMoney(Number(acc.topupThisMonth ?? acc.currentMonthTopUp ?? 0))}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Top-Up Last Month: </span>
                            <span className="font-semibold text-slate-700">
                              ${formatMoney(Number(acc.topupLastMonth ?? 0))}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Last Topup Date: </span>
                            {lastTopupStr != null ? (
                              <span className="font-medium text-slate-600" title={acc.lastTopupDate ? formatDateTime(acc.lastTopupDate) : ""}>
                                {lastTopupStr}
                              </span>
                            ) : (
                              <span className="text-slate-400 italic">N/A</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 sm:px-5 whitespace-nowrap">
                        {prepaidStr != null ? (
                          <span className="font-semibold text-emerald-600">${prepaidStr}</span>
                        ) : (
                          <span className="text-xs text-slate-400 italic" title="Prepaid Funds unavailable — needs a MANAGE-permission token or the account is not a prepay account">N/A</span>
                        )}
                      </td>
                      <td className="py-3 px-4 sm:px-5">
                        <span className={`font-semibold ${Number(acc.metaBalance) > 0 ? "text-emerald-600" : "text-slate-600"}`}>
                          ${formatMoney(Number(acc.metaBalance || 0))}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 sm:px-5">
                          {acc.uid ? (
                            <div className="text-xs">
                              <p className="text-slate-900 truncate">{acc.email || "—"}</p>
                              <p className="text-slate-400 font-mono truncate">{acc.uid?.slice(0, 14)}...</p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 italic">Unassigned</span>
                          )}
                        </td>
                      )}
                      <td className="py-3 px-4 sm:px-5">
                        <div className="flex items-center gap-1.5">
                          {acc.syncStatus === "synced" ? <CheckCircle size={14} className="text-emerald-500" /> : acc.syncStatus === "error" ? <XCircle size={14} className="text-red-500" /> : <AlertTriangle size={14} className="text-amber-400" />}
                          <span className="text-xs text-slate-500" title={acc.lastSyncedAt ? formatDateTime(acc.lastSyncedAt) : ""}>
                            {acc.lastSyncedAt ? timeAgo(acc.lastSyncedAt) : EM_DASH}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 sm:px-5">
                        <div className="flex flex-col items-stretch gap-1">
                          {canManage && (
                            <button
                              onClick={() => handleTopUp(acc)}
                              className="text-emerald-600 hover:text-emerald-800 border border-emerald-200 hover:bg-emerald-50 p-1 rounded-md transition text-xs font-medium flex items-center justify-center gap-1"
                            >
                              <DollarSign size={12} /> Top-Up
                            </button>
                          )}
                          {acc.uid && canAssign ? (
                            <button
                              onClick={() => handleUnassign(acc._id, acc.name)}
                              className="text-amber-600 hover:text-amber-800 border border-amber-200 hover:bg-amber-50 p-1 rounded-md transition text-xs font-medium flex items-center justify-center gap-1"
                            >
                              <UserX size={12} /> Unassign
                            </button>
                          ) : null}
                          {isAdmin && (
                            <button
                              onClick={() => deleteAccount(acc._id)}
                              className="text-red-500 border border-red-200 hover:text-red-700 hover:bg-red-50 p-1 rounded-md transition text-xs font-medium"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-100 bg-slate-50/60 px-4 sm:px-5 py-3 sm:py-3.5 rounded-b-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
              <p className="text-xs text-slate-500 tabular-nums sm:text-sm">
                Page {page} of {totalPages}
              </p>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  aria-label="Previous page"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed sm:px-3 sm:py-2 sm:text-sm"
                >
                  <ChevronLeft size={14} />
                  <span className="hidden sm:inline">Prev</span>
                </button>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  aria-label="Next page"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed sm:px-3 sm:py-2 sm:text-sm"
                >
                  <span className="hidden sm:inline">Next</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </>
      ) : adAccountsQuery.isError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm">
          <span className="min-w-0 flex-1 break-words">Failed to load ad accounts</span>
          <p className="text-xs sm:text-sm text-red-700">{adAccountsQuery.error?.message || "Unknown error"}</p>
          <button onClick={() => adAccountsQuery.refetch()} className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
            Retry
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-8 sm:p-10 text-center">
          <Megaphone size={48} className="mx-auto text-slate-300 mb-3" />
          <p className="text-slate-500 font-medium">No ad accounts found</p>
        </div>
      )}

      {importModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full mx-4">
            <div className="px-6 py-5 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">Import from Meta</h2>
              <p className="text-sm text-slate-500 mt-1">
                {metaAccountsQuery.isLoading
                  ? "Loading accounts from Meta…"
                  : `Choose how to replace existing ad accounts with ${metaAccounts.length} accounts from Meta.`}
              </p>
            </div>
            <div className="px-6 py-5 space-y-4">
              {metaAccountsQuery.isLoading ? (
                <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Loading Meta accounts">
                  <div className="h-20 rounded-xl bg-slate-100" />
                  <div className="h-20 rounded-xl bg-slate-100" />
                </div>
              ) : metaAccounts.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-4">No Meta accounts found. Fetch accounts from Meta BM first (Meta API Settings).</p>
              ) : (
                <>
                  <button onClick={() => runImport("all")} disabled={importing} className="w-full text-left border border-red-200 bg-red-50/50 hover:bg-red-50 rounded-xl p-4 transition disabled:opacity-50">
                    <p className="text-sm font-semibold text-red-700">Replace All</p>
                    <p className="text-xs text-red-600 mt-1">Warning: Choosing Replace All will replace all existing ad accounts, including those that are currently assigned to users. This may cause assigned ad accounts to be removed or lose their assignments.</p>
                  </button>
                  <button onClick={() => runImport("unassigned")} disabled={importing} className="w-full text-left border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50 rounded-xl p-4 transition disabled:opacity-50">
                    <p className="text-sm font-semibold text-emerald-700">Replace but Not Assigned</p>
                    <p className="text-xs text-emerald-600 mt-1">Replaces only the ad accounts that are not assigned to any user. All currently assigned ad accounts will remain intact.</p>
                  </button>
                </>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end">
              <button onClick={() => setImportModal(false)} disabled={importing} className="border border-slate-200 text-slate-700 rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-50 transition disabled:opacity-50">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {assignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full mx-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Assign Ad Accounts</h2>
                <p className="text-sm text-slate-500 mt-0.5">Select accounts and choose a user to assign them to</p>
              </div>
              <button onClick={() => setAssignModal(false)} className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition"><X size={20} /></button>
            </div>

            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="flex border-b border-slate-200 shrink-0">
                <button onClick={() => setAssignTab("accounts")} className={`flex-1 px-4 py-3 text-sm font-medium text-center transition ${assignTab === "accounts" ? "text-[#E05305] border-b-2 border-[#E05305]" : "text-slate-500 hover:text-slate-700"}`}>
                  Select Accounts
                </button>
                <button onClick={() => setAssignTab("user")} className={`flex-1 px-4 py-3 text-sm font-medium text-center transition ${assignTab === "user" ? "text-[#E05305] border-b-2 border-[#E05305]" : "text-slate-500 hover:text-slate-700"}`}>
                  Select User
                </button>
              </div>
              {assignTab === "accounts" ? (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="p-4 border-b border-slate-100 space-y-3 shrink-0">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-700">Select Accounts <span className="ml-2 text-xs text-slate-400 font-normal">{unassignedAccounts.length} unassigned</span></h3>
                      <div className="flex items-center gap-2">
                        <button onClick={selectAllUnassigned} className="text-xs text-blue-600 hover:text-blue-800 font-medium">Select All</button>
                        <span className="text-xs text-slate-300">|</span>
                        <button onClick={deselectAll} className="text-xs text-slate-500 hover:text-slate-700 font-medium">Clear</button>
                      </div>
                    </div>
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input type="text" placeholder="Search accounts by name or ID..." value={accountSearch} onChange={(e) => setAccountSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto min-h-0">
                    {unassignedAccounts.length > 0 ? (
                      <div className="divide-y divide-slate-100">
                        {(accountSearch
                          ? unassignedAccounts.filter((a) => {
                              const q = accountSearch.toLowerCase();
                              return a.name?.toLowerCase().includes(q) || a.metaAccountId?.toLowerCase().includes(q) || a.accountId?.toLowerCase().includes(q);
                            })
                          : unassignedAccounts
                        ).map((acc) => {
                          const isSelected = selectedAccounts.includes(acc._id);
                          return (
                            <label key={acc._id} className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition ${isSelected ? "bg-[#E05305]/5" : "hover:bg-slate-50"}`}>
                              <input type="checkbox" checked={isSelected} onChange={() => toggleAccountSelection(acc._id)} className="w-4 h-4 rounded border-slate-300 text-[#E05305] focus:ring-[#E05305] shrink-0" />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-slate-900 truncate">{acc.name}</p>
                                <p className="text-xs text-slate-400 font-mono truncate">ID: {(acc.metaAccountId || acc.accountId || "").replace(/^act_/, "")}</p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-sm font-semibold text-slate-900">${formatMoney(Number(acc.metaSpendCap || acc.spendCap || 0))}</p>
                                <p className="text-xs text-slate-400">{acc.currency || "USD"}</p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    ) : <div className="p-8 text-center"><Megaphone size={32} className="mx-auto text-slate-300 mb-2" /><p className="text-sm text-slate-500">No unassigned accounts</p></div>}
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="p-4 border-b border-slate-100 shrink-0">
                    <h3 className="text-sm font-semibold text-slate-700 mb-3">Select User</h3>
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input type="text" placeholder="Search by name, email, or UID..." value={userSearch} onChange={(e) => setUserSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto min-h-0">
                    {filteredUsers.length > 0 ? filteredUsers.map((u) => {
                      const isSelected = selectedUser?.uid === u.uid;
                      return (
                        <button key={u.uid} onClick={() => { setSelectedUser(u); }}
                          className={`w-full flex items-center gap-3 px-4 py-3 text-left text-sm hover:bg-slate-50 transition ${isSelected ? "bg-[#E05305]/5 border-l-2 border-[#E05305]" : ""}`}>
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${isSelected ? "bg-[#E05305] text-white" : "bg-slate-100 text-slate-600"}`}>
                            {(u.displayName || u.email || "U").charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <HighlightedName name={u.displayName || "Unnamed User"} className="text-[13px] leading-5 max-w-full" />
                            <p className="text-xs text-slate-400 truncate">{u.email}</p>
                          </div>
                          {isSelected && <CheckCircle size={16} className="text-[#E05305] shrink-0" />}
                        </button>
                      );
                    }) : <p className="p-4 text-sm text-slate-400 text-center">No users found</p>}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between shrink-0">
              <div className="text-sm text-slate-500">
                {selectedAccounts.length > 0 ? <span><span className="font-semibold text-slate-700">{selectedAccounts.length}</span> account(s) selected {selectedUser && <span>&rarr; <HighlightedName name={selectedUser.displayName || selectedUser.email} className="text-[11px] leading-4 align-middle" /></span>}</span> : <span>Select accounts and a user to assign</span>}
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setAssignModal(false)} className="border border-slate-200 text-slate-700 rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-50 transition">Cancel</button>
                <button onClick={handleAssign} disabled={selectedAccounts.length === 0 || !selectedUser} className="bg-[#E05305] text-white rounded-lg px-5 py-2 text-sm font-medium hover:bg-[#c84a04] transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5">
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