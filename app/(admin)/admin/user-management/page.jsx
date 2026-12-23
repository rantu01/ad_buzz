"use client";

import { useEffect, useId, useState } from "react";
import Swal from "sweetalert2";
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  RefreshCw,
  Save,
  Search,
  SearchX,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAdmin } from "../components/AdminProvider";
import { ROLE_LABELS, hasPermission } from "@/lib/permissions";
import ModalFrame from "@/app/Component/ModalFrame";
import { HighlightedName, HighlightedGroupNo, isSystemUserRole } from "@/app/Component/UserIdentity";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { adminFetch } from "@/lib/adminFetch";
import {
  CUSTOMER_TYPE_BDT,
  CUSTOMER_TYPE_GROUPS,
  formatAmount,
  formatConversionLabel,
  formatUsd,
  formatUsdt,
  getCustomerTypeMeta,
  getUsdtRateFromSettings,
  isGlobalClient,
  normalizeCustomerType,
  round2,
  usdToUsdt,
  usdtToUsd,
} from "@/lib/currency";

const ITEMS_PER_PAGE = 20;
const EMPTY_CREATE_FORM = {
  email: "",
  password: "",
  displayName: "",
  confirmPassword: "",
  groupName: "",
  customerType: CUSTOMER_TYPE_BDT,
};

function getInitials(name, email) {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function RoleBadge({ role, label }) {
  const isAdminRole = role === "admin";
  const isStaffRole = role && role !== "customer" && !isAdminRole;
  const toneClass = isAdminRole
    ? "border-purple-200 bg-purple-50 text-purple-700"
    : isStaffRole
      ? "border-primary-200 bg-primary-100/70 text-primary"
      : "border-slate-200 bg-slate-50 text-slate-600";

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneClass}`}
    >
      {label}
    </span>
  );
}

function CustomerTypeBadge({ customerType }) {
  const meta = getCustomerTypeMeta(customerType);
  const isGlobal = meta.value === "global_client";
  const toneClass = isGlobal
    ? "border-sky-200 bg-sky-50 text-sky-700"
    : "border-slate-200 bg-slate-50 text-slate-600";

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${toneClass}`}
      title={meta.plan}
    >
      {meta.label}
    </span>
  );
}

function StatusBadge({ status }) {
  const value = status || "active";
  const isActive = value === "active";
  const toneClass = isActive
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : "border-slate-200 bg-slate-100 text-slate-600";
  const dotClass = isActive ? "bg-emerald-500" : "bg-slate-400";

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${toneClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden="true" />
      {value}
    </span>
  );
}

function UserAvatar({ name, email, role }) {
  const isAdminRole = role === "admin";
  const isStaffRole = role && role !== "customer" && !isAdminRole;
  const toneClass = isAdminRole
    ? "bg-purple-100 text-purple-700"
    : isStaffRole
      ? "bg-primary-100 text-primary"
      : "bg-secondary-100 text-secondary-700";

  return (
    <span
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${toneClass}`}
      aria-hidden="true"
    >
      {getInitials(name, email)}
    </span>
  );
}

function LoadingSkeleton() {
  return (
    <>
      {/* Mobile skeleton (< md) */}
      <div className="divide-y divide-slate-100 md:hidden">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="space-y-3 p-4 animate-pulse">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="h-9 w-9 shrink-0 rounded-xl bg-slate-200" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="h-4 w-3/5 rounded bg-slate-200" />
                  <div className="h-3 w-4/5 rounded bg-slate-100" />
                </div>
              </div>
              <div className="h-5 w-16 rounded-full bg-slate-100" />
            </div>
            <div className="h-14 w-full rounded-xl bg-slate-50" />
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-2">
                <div className="h-9 w-24 rounded-xl bg-slate-100" />
                <div className="h-9 w-24 rounded-xl bg-slate-100" />
              </div>
              <div className="h-9 w-16 rounded-xl bg-slate-200" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop skeleton (md+) */}
      <div className="hidden divide-y divide-slate-100 md:block">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-4 animate-pulse">
            <div className="flex w-1/4 items-center gap-3">
              <div className="h-9 w-9 shrink-0 rounded-xl bg-slate-200" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="h-4 w-32 rounded bg-slate-200" />
                <div className="h-3 w-40 rounded bg-slate-100" />
              </div>
            </div>
            <div className="w-1/6 space-y-1.5">
              <div className="h-3.5 w-20 rounded bg-slate-200" />
              <div className="h-3 w-24 rounded bg-slate-100" />
            </div>
            <div className="h-5 w-20 rounded-full bg-slate-100" />
            <div className="h-4 w-24 rounded bg-slate-200" />
            <div className="h-5 w-16 rounded-full bg-slate-100" />
            <div className="ml-auto h-8 w-16 rounded-xl bg-slate-100" />
          </div>
        ))}
      </div>
    </>
  );
}

export default function UserManagementPage() {
  const { profile, access } = useAdmin();
  const settings = useSettings();
  const usdtRate = getUsdtRateFromSettings(settings);
  const role = profile?.role || "customer";
  const isAdmin = role === "admin";
  const livePerms = access?.permissions;
  const canManageBalance = hasPermission(role, "manage_user_balance", livePerms);
  const canCreateUsers = hasPermission(role, "create_users", livePerms);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE_FORM);
  const [editForm, setEditForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [roleOptions, setRoleOptions] = useState(
    Object.entries(ROLE_LABELS).map(([key, label]) => ({ key, label }))
  );

  const getRoleLabel = (roleKey) => {
    const match = roleOptions.find((r) => r.key === roleKey);
    return match?.label || ROLE_LABELS[roleKey] || roleKey || "Customer";
  };

  const loadUsers = async (targetPage = page, q = search) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if ((q || "").trim()) params.set("search", q.trim());
      params.set("page", String(targetPage));
      params.set("limit", String(ITEMS_PER_PAGE));
      const usersRes = await adminFetch(`/api/admin/users?${params}`);
      const data = await usersRes.json();
      if (!usersRes.ok || !data.success) {
        throw new Error(data.message || "Failed to load users.");
      }
      setUsers(data.users || []);
      setTotalUsers(typeof data.total === "number" ? data.total : (data.users || []).length);
      setTotalPages(
        typeof data.totalPages === "number"
          ? data.totalPages
          : Math.ceil((data.users || []).length / ITEMS_PER_PAGE)
      );
      setLoadError("");
    } catch (error) {
      setLoadError(error.message || "Failed to load users.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const rolesRes = await adminFetch("/api/admin/roles");
        const rolesData = await rolesRes.json().catch(() => ({}));
        if (active && Array.isArray(rolesData.roles) && rolesData.roles.length) {
          setRoleOptions(
            rolesData.roles.map((r) => ({ key: r.key, label: r.label || r.name || r.key }))
          );
        }
      } catch {
        /* role labels fall back to defaults */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const updateUser = async (uid, updateFields, silent = false) => {
    const response = await adminFetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid, callerUid: profile?.uid, ...updateFields }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      if (!silent)
        await Swal.fire({
          icon: "error",
          title: "Update failed",
          text: result.message || "Please try again.",
        });
      return false;
    }
    const { password: _pw, ...safeFields } = updateFields || {};
    setUsers((prev) =>
      prev.map((u) => {
        if (u.uid !== uid) return u;
        const merged = { ...u, ...safeFields };
        if (safeFields.availableBalanceUSDT !== undefined) {
          delete merged.availableBalanceUSDT;
          if (result.user?.availableBalance !== undefined) {
            merged.availableBalance = result.user.availableBalance;
          }
        }
        if (result.user?.customerType) merged.customerType = result.user.customerType;
        return merged;
      })
    );
    return true;
  };

  async function handleCreateUser(e) {
    e.preventDefault();
    if (!createForm.email.trim() || !createForm.password) {
      Swal.fire("Required", "Email and password are required.", "warning");
      return;
    }
    if (createForm.password.length < 6) {
      Swal.fire("Weak Password", "Password must be at least 6 characters.", "warning");
      return;
    }
    if (createForm.password !== createForm.confirmPassword) {
      Swal.fire("Error", "Passwords do not match.", "warning");
      return;
    }
    if (!createForm.groupName.trim()) {
      Swal.fire("Required", "Group No is required.", "warning");
      return;
    }
    setSaving(true);
    try {
      const res = await adminFetch("/api/admin/create-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: createForm.email.trim(),
          password: createForm.password,
          displayName: createForm.displayName.trim(),
          groupName: createForm.groupName.trim(),
          customerType: createForm.customerType,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to create user.");
      Swal.fire({
        icon: "success",
        title: "User Created",
        text: `Account created for ${data.user.email}`,
        timer: 2000,
        showConfirmButton: false,
      });
      setShowCreateModal(false);
      setCreateForm(EMPTY_CREATE_FORM);
      if (data.user) {
        setUsers((prev) =>
          page === 1 && !search.trim() ? [data.user, ...prev].slice(0, ITEMS_PER_PAGE) : prev
        );
        setTotalUsers((t) => t + 1);
        setTotalPages((tp) => Math.max(1, Math.ceil((totalUsers + 1) / ITEMS_PER_PAGE)));
      } else {
        loadUsers(page, search);
      }
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  function openEditModal(user) {
    const customerType = normalizeCustomerType(user.customerType);
    const balanceUSD = Number(user.availableBalance || 0);
    setEditForm({
      uid: user.uid,
      numericId: user.numericId || "",
      customId: user.customId || "",
      displayName: user.displayName || "",
      email: user.email || "",
      role: user.role || "customer",
      customerType,
      availableBalance: isGlobalClient(customerType)
        ? usdToUsdt(balanceUSD, usdtRate)
        : balanceUSD,
      accountStatus: user.accountStatus || "active",
      password: "",
      dollarRate: user.dollarRate || "",
      groupName: user.groupName || "",
    });
    setEditingUser(user);
  }

  function handleEditCustomerTypeChange(nextType) {
    const previousType = normalizeCustomerType(editForm.customerType);
    if (nextType === previousType) return;
    const numericDisplay = Number(editForm.availableBalance || 0);
    const balanceUSD = isGlobalClient(previousType)
      ? usdtToUsd(numericDisplay, usdtRate)
      : numericDisplay;
    setEditForm((prev) => ({
      ...prev,
      customerType: nextType,
      availableBalance: isGlobalClient(nextType)
        ? usdToUsdt(balanceUSD, usdtRate)
        : round2(balanceUSD),
    }));
  }

  async function handleSaveEdit() {
    const uid = editForm.uid;
    const originalCustomerType = normalizeCustomerType(editingUser?.customerType);
    const selectedCustomerType = normalizeCustomerType(editForm.customerType);
    const numericBalanceInput = Number(editForm.availableBalance);
    if (
      editForm.availableBalance !== "" &&
      (!Number.isFinite(numericBalanceInput) || numericBalanceInput < 0)
    ) {
      Swal.fire(
        "Invalid balance",
        `Enter a valid non-negative ${isGlobalClient(selectedCustomerType) ? "USDT" : "USD"} balance.`,
        "warning"
      );
      return;
    }
    setSaving(true);
    try {
      const updates = {};

      if (editForm.displayName !== editingUser.displayName) {
        updates.displayName = editForm.displayName;
      }
      if (editForm.role !== editingUser.role && isAdmin) {
        updates.role = editForm.role;
      }
      if (selectedCustomerType !== originalCustomerType) {
        updates.customerType = selectedCustomerType;
      }
      const originalBalanceUSD = Number(editingUser.availableBalance || 0);
      const enteredBalance = editForm.availableBalance === "" ? 0 : numericBalanceInput;
      const nextBalanceUSD = isGlobalClient(selectedCustomerType)
        ? usdtToUsd(enteredBalance, usdtRate)
        : round2(enteredBalance);
      if (Math.abs(nextBalanceUSD - originalBalanceUSD) >= 0.005) {
        if (isGlobalClient(selectedCustomerType)) {
          updates.availableBalanceUSDT = enteredBalance;
        } else {
          updates.availableBalance = enteredBalance;
        }
      }
      if (editForm.accountStatus !== (editingUser.accountStatus || "active")) {
        updates.accountStatus = editForm.accountStatus;
      }
      if (editForm.dollarRate !== (editingUser.dollarRate || "")) {
        updates.dollarRate = editForm.dollarRate ? Number(editForm.dollarRate) : null;
      }

      if (editForm.groupName !== (editingUser.groupName || "")) {
        updates.groupName = editForm.groupName;
      }

      if (editForm.password) {
        updates.password = editForm.password;
      }

      const success = await updateUser(uid, updates, false);
      if (success) {
        await Swal.fire({
          icon: "success",
          title: "User updated",
          timer: 1200,
          showConfirmButton: false,
        });
        setEditingUser(null);
      }
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteUser() {
    const result = await Swal.fire({
      icon: "warning",
      title: "Delete User?",
      text: `This will permanently delete ${editingUser.displayName || editingUser.email}. This action cannot be undone.`,
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      confirmButtonText: "Yes, delete permanently",
      cancelButtonText: "Cancel",
    });

    if (!result.isConfirmed) return;

    setSaving(true);
    try {
      const res = await adminFetch("/api/admin/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: editingUser.uid, callerUid: profile?.uid }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to delete user.");

      await Swal.fire({
        icon: "success",
        title: "User Deleted",
        timer: 1200,
        showConfirmButton: false,
      });
      setEditingUser(null);
      if (users.length <= 1 && page > 1) {
        const p = page - 1;
        setPage(p);
        loadUsers(p, search);
        setTotalUsers((t) => Math.max(0, t - 1));
      } else {
        setUsers((prev) => prev.filter((u) => u.uid !== editingUser.uid));
        setTotalUsers((t) => Math.max(0, t - 1));
      }
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setSaving(false);
    }
  }

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return "0.00";
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const getInlineBalanceValue = (user) =>
    isGlobalClient(user.customerType)
      ? usdToUsdt(Number(user.availableBalance || 0), usdtRate)
      : Number(user.availableBalance || 0);

  const handleInlineBalanceBlur = (user, rawValue, inputEl) => {
    if (isGlobalClient(user.customerType)) {
      const numeric = Number(rawValue);
      if (rawValue === "" || !Number.isFinite(numeric) || numeric < 0) {
        Swal.fire("Invalid balance", "Enter a valid non-negative USDT balance.", "warning");
        if (inputEl) inputEl.value = getInlineBalanceValue(user);
        return;
      }
      if (Math.abs(numeric - getInlineBalanceValue(user)) >= 0.005) {
        updateUser(user.uid, { availableBalanceUSDT: numeric });
      }
      return;
    }
    if (rawValue !== "" && Number(rawValue) !== Number(user.availableBalance || 0)) {
      updateUser(user.uid, { availableBalance: rawValue });
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      loadUsers(1, search);
    }, search ? 400 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const goToPage = (p) => {
    setPage(p);
    loadUsers(p, search);
  };

  const closeCreateModal = () => {
    setShowCreateModal(false);
    setCreateForm(EMPTY_CREATE_FORM);
  };

  const startIndex = totalUsers === 0 ? 0 : Math.min((page - 1) * ITEMS_PER_PAGE + 1, totalUsers);
  const endIndex = Math.min(page * ITEMS_PER_PAGE, totalUsers);

  return (
    <div className="min-w-0 space-y-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-secondary">
            Directory &amp; Access
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            User Management
          </h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Manage customer and staff accounts, roles, balances, and account status.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canCreateUsers && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-secondary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-95 active:scale-[0.99]"
            >
              <Plus className="h-4 w-4" />
              Create User
            </button>
          )}
        </div>
      </div>

      {/* Main users card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {/* Toolbar */}
        <div className="border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2.5">
              <h2 className="text-sm font-semibold text-slate-900 sm:text-base">
                All Users
              </h2>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
                {totalUsers.toLocaleString()}
              </span>
            </div>

            <div className="relative w-full shrink-0 sm:max-w-xs">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                <Search className="h-4 w-4" aria-hidden="true" />
              </span>
              <input
                type="text"
                placeholder="Search by email, name, or UID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search users"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400 transition hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Body */}
        {loading ? (
          <LoadingSkeleton />
        ) : users.length ? (
          <>
            {/* Mobile Compact Card View (< md) */}
            <div className="divide-y divide-slate-100 md:hidden">
              {users.map((user) => (
                <article key={user.uid} className="space-y-3 p-4 transition-colors hover:bg-slate-50/50">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <UserAvatar name={user.displayName} email={user.email} role={user.role} />
                      <div className="min-w-0 flex-1">
                        <div className="min-w-0">
                          <HighlightedName
                            name={user.displayName || user.email || user.uid}
                            className="text-sm leading-5"
                          />
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">{user.email}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <CustomerTypeBadge customerType={user.customerType} />
                          <span className="truncate text-[10px] text-slate-400">
                            {getCustomerTypeMeta(user.customerType).plan}
                          </span>
                        </div>
                      </div>
                    </div>
                    <RoleBadge role={user.role} label={getRoleLabel(user.role)} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5">
                    <div className="min-w-0">
                      <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
                        Balance
                      </span>
                      {isGlobalClient(user.customerType) ? (
                        <>
                          <span className="mt-0.5 block truncate text-xs font-semibold text-slate-900 tabular-nums">
                            {formatAmount(usdToUsdt(Number(user.availableBalance || 0), usdtRate))} USDT
                          </span>
                          <span
                            className="block truncate text-[10px] text-slate-400 tabular-nums"
                            title={formatConversionLabel(usdtRate)}
                          >
                            ≈ {formatUsd(Number(user.availableBalance || 0))} USD
                          </span>
                        </>
                      ) : (
                        <span className="mt-0.5 block truncate text-xs font-semibold text-slate-900 tabular-nums">
                          ${formatMoney(user.availableBalance || 0)}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
                        ID / Group No
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[11px] font-medium text-slate-700">
                        {user.customId || user.numericId || "\u2014"}
                      </span>
                      <div className="mt-1 min-w-0">
                        <HighlightedGroupNo
                          groupNo={user.groupName || user.groupNo}
                          showEmpty
                          fallback="No group"
                          className="text-[10px] leading-4"
                        />
                      </div>
                    </div>
                    <div className="flex flex-col items-end justify-center">
                      <StatusBadge status={user.accountStatus} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {canManageBalance && (
                        <div className="flex items-center gap-1">
                          <input
                            key={`${user.uid}-${normalizeCustomerType(user.customerType)}-${user.availableBalance || 0}`}
                            type="number"
                            step="0.01"
                            min="0"
                            defaultValue={getInlineBalanceValue(user)}
                            title={
                              isGlobalClient(user.customerType)
                                ? `Balance in USDT (${formatConversionLabel(usdtRate)})`
                                : undefined
                            }
                            aria-label={`${isGlobalClient(user.customerType) ? "USDT balance" : "Balance"} for ${user.displayName || user.email}`}
                            className="min-h-[38px] w-24 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 tabular-nums transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                            onBlur={(e) => handleInlineBalanceBlur(user, e.target.value, e.target)}
                          />
                          {isGlobalClient(user.customerType) && (
                            <span className="text-[10px] font-semibold text-slate-500">USDT</span>
                          )}
                        </div>
                      )}
                      <select
                        defaultValue={user.accountStatus || "active"}
                        onChange={(e) => updateUser(user.uid, { accountStatus: e.target.value })}
                        disabled={!canManageBalance}
                        aria-label={`Status for ${user.displayName || user.email}`}
                        className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium capitalize text-slate-700 transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:bg-slate-50 disabled:text-slate-400"
                      >
                        <option value="active">Active</option>
                        <option value="frozen">Frozen</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditModal(user)}
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {/* Tablet & Desktop Table View (md+) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="whitespace-nowrap px-5 py-3.5">User Name</th>
                    <th className="whitespace-nowrap px-4 py-3.5">ID / Group No</th>
                    <th className="whitespace-nowrap px-4 py-3.5">Role</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-right">Balance</th>
                    <th className="whitespace-nowrap px-4 py-3.5 text-center">Status</th>
                    <th className="whitespace-nowrap px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((user) => (
                    <tr key={user.uid} className="transition-colors hover:bg-slate-50/70">
                      <td className="max-w-[280px] px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <UserAvatar name={user.displayName} email={user.email} role={user.role} />
                          <div className="min-w-0">
                            <div className="min-w-0">
                              <HighlightedName
                                name={user.displayName || user.email || user.uid}
                                className="text-sm leading-5"
                              />
                            </div>
                            <p className="mt-1 truncate text-xs text-slate-500">{user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <p className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-600">
                          {user.customId || user.numericId || "\u2014"}
                        </p>
                        <div className="mt-1.5">
                          <HighlightedGroupNo
                            groupNo={user.groupName || user.groupNo}
                            showEmpty
                            fallback="No group"
                            className="text-[11px] leading-4"
                          />
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <RoleBadge role={user.role} label={getRoleLabel(user.role)} />
                        <div className="mt-1.5 flex items-center">
                          <CustomerTypeBadge customerType={user.customerType} />
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        {isGlobalClient(user.customerType) ? (
                          <>
                            <span className="block font-semibold text-slate-900 tabular-nums">
                              {formatAmount(usdToUsdt(Number(user.availableBalance || 0), usdtRate))} USDT
                            </span>
                            <span
                              className="block text-[11px] text-slate-400 tabular-nums"
                              title={formatConversionLabel(usdtRate)}
                            >
                              ≈ {formatUsd(Number(user.availableBalance || 0))} USD
                            </span>
                          </>
                        ) : (
                          <span className="font-semibold text-slate-900 tabular-nums">
                            ${formatMoney(user.availableBalance || 0)}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-center">
                        <StatusBadge status={user.accountStatus} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(user)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination footer */}
            <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
                <p className="text-xs text-slate-500 tabular-nums sm:text-sm">
                  Showing <span className="font-semibold text-slate-700">{startIndex}–{endIndex}</span>{" "}
                  of <span className="font-semibold text-slate-700">{totalUsers.toLocaleString()}</span>{" "}
                  users
                </p>
                {totalPages > 1 && (
                  <div className="flex items-center gap-2">
                    <span className="hidden text-xs text-slate-400 tabular-nums sm:inline">
                      Page {page} of {totalPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => goToPage(page - 1)}
                        disabled={page <= 1}
                        aria-label="Previous page"
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 sm:px-3"
                      >
                        <ChevronLeft size={14} />
                        <span className="hidden sm:inline">Prev</span>
                      </button>
                      <span className="px-1 text-xs font-medium text-slate-600 tabular-nums sm:hidden">
                        {page}/{totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => goToPage(page + 1)}
                        disabled={page >= totalPages}
                        aria-label="Next page"
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 sm:px-3"
                      >
                        <span className="hidden sm:inline">Next</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              {search ? <SearchX size={22} /> : <Users size={22} />}
            </span>
            <p className={`mt-3 text-sm font-semibold ${loadError ? "text-red-700" : "text-slate-700"}`} role={loadError ? "alert" : undefined}>
              {loadError || (search ? "No matching users found" : "No users found")}
            </p>
            {!loadError && (
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                {search
                  ? `We couldn't find any user matching "${search}". Try a different name, email, or UID.`
                  : "Users will appear here once accounts are registered or created."}
              </p>
            )}
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
              >
                <X size={13} />
                Clear search
              </button>
            )}
          </div>
        )}
      </section>

      {/* Create User modal */}
      {showCreateModal && (
        <ModalFrame
          onClose={closeCreateModal}
          labelledBy="create-user-modal-title"
          closeDisabled={saving}
          className="max-w-md"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-secondary-100 text-secondary-700">
                  <UserPlus size={17} />
                </span>
                <h2
                  id="create-user-modal-title"
                  className="text-base font-semibold text-slate-900 sm:text-lg"
                >
                  Create User Account
                </h2>
              </div>
              <p className="mt-1 pl-10 text-xs text-slate-500">
                Add a new customer or team member account.
              </p>
            </div>
            <button
              type="button"
              onClick={closeCreateModal}
              disabled={saving}
              aria-label="Close modal"
              className="shrink-0 rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleCreateUser} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
              <InputField
                label="User Name"
                value={createForm.displayName}
                onChange={(v) => setCreateForm((p) => ({ ...p, displayName: v }))}
                placeholder="e.g. John Doe"
                required={false}
              />
              <InputField
                label="Group No *"
                value={createForm.groupName}
                onChange={(v) => setCreateForm((p) => ({ ...p, groupName: v }))}
                placeholder="e.g. G-101 / Marketing Team"
              />
              <div>
                <label
                  htmlFor="create-user-customer-type"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Customer Type
                </label>
                <select
                  id="create-user-customer-type"
                  value={createForm.customerType}
                  onChange={(e) => setCreateForm((p) => ({ ...p, customerType: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                >
                  {CUSTOMER_TYPE_GROUPS.map((group) => (
                    <optgroup key={group.plan} label={group.plan}>
                      {group.options.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  {getCustomerTypeMeta(createForm.customerType).plan} · Account currency:{" "}
                  {getCustomerTypeMeta(createForm.customerType).currency}
                  {isGlobalClient(createForm.customerType)
                    ? ` · ${formatConversionLabel(usdtRate)}`
                    : ""}
                </p>
              </div>
              <InputField
                label="Email *"
                value={createForm.email}
                onChange={(v) => setCreateForm((p) => ({ ...p, email: v }))}
                placeholder="user@example.com"
                type="email"
              />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <InputField
                  label="Password *"
                  value={createForm.password}
                  onChange={(v) => setCreateForm((p) => ({ ...p, password: v }))}
                  placeholder="Min 6 characters"
                  type="password"
                />
                <InputField
                  label="Confirm Password *"
                  value={createForm.confirmPassword}
                  onChange={(v) => setCreateForm((p) => ({ ...p, confirmPassword: v }))}
                  placeholder="Re-enter password"
                  type="password"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">
              <button
                type="button"
                onClick={closeCreateModal}
                disabled={saving}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-secondary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving && <RefreshCw className="h-4 w-4 animate-spin" />}
                {saving ? "Creating..." : "Create Account"}
              </button>
            </div>
          </form>
        </ModalFrame>
      )}

      {/* Edit User modal */}
      {editingUser && (
        <ModalFrame
          onClose={() => setEditingUser(null)}
          labelledBy="edit-user-modal-title"
          closeDisabled={saving}
          className="max-w-xl"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <UserAvatar
                name={editingUser.displayName}
                email={editingUser.email}
                role={editingUser.role}
              />
              <div className="min-w-0">
                <h2
                  id="edit-user-modal-title"
                  className="truncate text-base font-semibold text-slate-900 sm:text-lg"
                >
                  Edit User
                </h2>
                <p className="truncate text-xs text-slate-500">
                  {editingUser.displayName || editingUser.email}{" "}
                  <span className="font-mono text-slate-400">
                    ({editingUser?.customId || `#${editForm.numericId}`})
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditingUser(null)}
              disabled={saving}
              aria-label="Close modal"
              className="shrink-0 rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <InputField
                label={isSystemUserRole(editingUser?.role) ? "Display Name" : "User Name"}
                value={editForm.displayName}
                onChange={(v) => setEditForm((p) => ({ ...p, displayName: v }))}
              />
              <InputField
                label="Group No"
                value={editForm.groupName}
                onChange={(v) => setEditForm((p) => ({ ...p, groupName: v }))}
                placeholder="e.g. G-101 / Marketing Team"
              />
            </div>

            <InputField
              label="Email"
              value={editForm.email}
              onChange={(v) => setEditForm((p) => ({ ...p, email: v }))}
              disabled
            />

            <div>
              <label
                htmlFor="edit-user-customer-type"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Customer Type
              </label>
              <select
                id="edit-user-customer-type"
                value={normalizeCustomerType(editForm.customerType)}
                onChange={(e) => handleEditCustomerTypeChange(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              >
                {CUSTOMER_TYPE_GROUPS.map((group) => (
                  <optgroup key={group.plan} label={group.plan}>
                    {group.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                {getCustomerTypeMeta(editForm.customerType).plan} · Account currency:{" "}
                {getCustomerTypeMeta(editForm.customerType).currency}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-user-role"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Role
                </label>
                <select
                  id="edit-user-role"
                  value={editForm.role}
                  onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value }))}
                  disabled={!isAdmin}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  {roleOptions.map(({ key, label }) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <InputField
                label="New Password (optional)"
                value={editForm.password}
                onChange={(v) => setEditForm((p) => ({ ...p, password: v }))}
                placeholder="Leave blank to keep"
                type="password"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <InputField
                  label={`Available Balance (${isGlobalClient(editForm.customerType) ? "USDT" : "USD"})`}
                  value={editForm.availableBalance}
                  onChange={(v) => setEditForm((p) => ({ ...p, availableBalance: v }))}
                  type="number"
                />
                {isGlobalClient(editForm.customerType) && (
                  <p className="mt-1 text-xs text-slate-500">
                    {formatUsdt(Number(editForm.availableBalance || 0) || 0)} ={" "}
                    {formatUsd(usdtToUsd(Number(editForm.availableBalance || 0) || 0, usdtRate))} USD ·{" "}
                    {formatConversionLabel(usdtRate)}
                  </p>
                )}
              </div>
              <InputField
                label="Dollar Rate (BDT per 1 USD)"
                value={editForm.dollarRate}
                onChange={(v) => setEditForm((p) => ({ ...p, dollarRate: v }))}
                placeholder="Global default: 129"
                type="number"
              />
            </div>

            <div>
              <label
                htmlFor="edit-user-status"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Account Status
              </label>
              <select
                id="edit-user-status"
                value={editForm.accountStatus}
                onChange={(e) => setEditForm((p) => ({ ...p, accountStatus: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              >
                <option value="active">Active</option>
                <option value="frozen">Frozen</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2.5 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <button
              type="button"
              onClick={handleDeleteUser}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-600 shadow-sm transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </button>
            <div className="flex items-center gap-2.5 sm:flex-1 sm:justify-end">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                disabled={saving}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 sm:flex-initial"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={saving}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-secondary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
              >
                {saving ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </ModalFrame>
      )}
    </div>
  );
}

function InputField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  disabled = false,
  required,
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <input
        id={id}
        type={type}
        required={required !== false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:bg-slate-50 disabled:text-slate-400"
      />
    </div>
  );
}
