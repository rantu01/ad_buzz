"use client";

import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { useAdmin } from "../components/AdminProvider";
import { ROLES, ROLE_LABELS, hasPermission } from "@/lib/permissions";
import { Plus, X, Edit3, Save, Trash2, User as UserIcon } from "lucide-react";
import Pagination from "@/app/Component/Pagination";

const ITEMS_PER_PAGE = 20;

export default function UserManagementPage() {
  const { profile, access } = useAdmin();
  const role = profile?.role || "customer";
  const isAdmin = role === "admin";
  const livePerms = access?.permissions;
  const canManageBalance = hasPermission(role, "manage_user_balance", livePerms);
  const canCreateUsers = hasPermission(role, "create_users", livePerms);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [createForm, setCreateForm] = useState({ email: "", password: "", displayName: "", confirmPassword: "", groupName: "" });
  const [editForm, setEditForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [roleOptions, setRoleOptions] = useState(Object.entries(ROLE_LABELS).map(([key, label]) => ({ key, label })));

  const loadRoles = async () => {
    try {
      const rolesRes = await fetch("/api/admin/roles");
      const rolesData = await rolesRes.json().catch(() => ({}));
      if (Array.isArray(rolesData.roles) && rolesData.roles.length) {
        setRoleOptions(rolesData.roles.map((r) => ({ key: r.key, label: r.label || r.name || r.key })));
      }
    } catch { /* role labels fall back to defaults */ }
  };

  const loadUsers = async (targetPage = page, q = search) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if ((q || "").trim()) params.set("search", q.trim());
      params.set("page", String(targetPage));
      params.set("limit", String(ITEMS_PER_PAGE));
      const usersRes = await fetch(`/api/admin/users?${params}`);
      const data = await usersRes.json();
      setUsers(data.users || []);
      setTotalUsers(typeof data.total === "number" ? data.total : (data.users || []).length);
      setTotalPages(
        typeof data.totalPages === "number"
          ? data.totalPages
          : Math.ceil((data.users || []).length / ITEMS_PER_PAGE)
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadRoles(); }, []);

  const updateUser = async (uid, updateFields, silent = false) => {
    const response = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid, callerUid: profile?.uid, ...updateFields }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      if (!silent) await Swal.fire({ icon: "error", title: "Update failed", text: result.message || "Please try again." });
      return false;
    }
    const { password: _pw, ...safeFields } = updateFields || {};
    setUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, ...safeFields } : u)));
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
      Swal.fire("Required", "Group name is required.", "warning");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/create-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: createForm.email.trim(),
          password: createForm.password,
          displayName: createForm.displayName.trim(),
          groupName: createForm.groupName.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to create user.");
      Swal.fire({ icon: "success", title: "User Created", text: `Account created for ${data.user.email}`, timer: 2000, showConfirmButton: false });
      setShowCreateModal(false);
      setCreateForm({ email: "", password: "", displayName: "", confirmPassword: "", groupName: "" });
      if (data.user) {
        setUsers((prev) => (page === 1 && !search.trim() ? [data.user, ...prev].slice(0, ITEMS_PER_PAGE) : prev));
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
    setEditForm({
      uid: user.uid,
      numericId: user.numericId || "",
      customId: user.customId || "",
      displayName: user.displayName || "",
      email: user.email || "",
      role: user.role || "customer",
      availableBalance: user.availableBalance || 0,
      accountStatus: user.accountStatus || "active",
      password: "",
      dollarRate: user.dollarRate || "",
      groupName: user.groupName || "",
    });
    setEditingUser(user);
  }

  async function handleSaveEdit() {
    const uid = editForm.uid;
    setSaving(true);
    try {
      const updates = {};

      if (editForm.displayName !== editingUser.displayName) {
        updates.displayName = editForm.displayName;
      }
      if (editForm.role !== editingUser.role && isAdmin) {
        updates.role = editForm.role;
      }
      if (Number(editForm.availableBalance) !== Number(editingUser.availableBalance || 0)) {
        updates.availableBalance = Number(editForm.availableBalance);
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
        await Swal.fire({ icon: "success", title: "User updated", timer: 1200, showConfirmButton: false });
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
      const res = await fetch("/api/admin/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: editingUser.uid, callerUid: profile?.uid }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to delete user.");

      await Swal.fire({ icon: "success", title: "User Deleted", timer: 1200, showConfirmButton: false });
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

  useEffect(() => {
    const t = setTimeout(() => { setPage(1); loadUsers(1, search); }, search ? 400 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const goToPage = (p) => {
    setPage(p);
    loadUsers(p, search);
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900">User Management</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">{totalUsers.toLocaleString()} total users</p>
        </div>
        {canCreateUsers && (
          <button onClick={() => setShowCreateModal(true)}
            className="flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
            style={{ backgroundColor: "#F48E2B" }}>
            <Plus className="h-4 w-4" /> Create User
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-4 sm:p-5 border-b border-slate-100">
          <div className="relative max-w-md w-full sm:max-w-xs">
            <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search by email, name, or UID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full border border-slate-200 rounded-lg pl-9 pr-3 py-2 text-sm bg-white outline-none focus:ring-2 focus:ring-orange-200 focus:border-orange-300"
            />
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {loading ? (
            <div className="space-y-3 md:hidden divide-y divide-slate-100">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="p-3.5 space-y-2.5 animate-pulse">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                        <UserIcon className="h-4 w-4" />
                      </div>
                      <div className="space-y-1">
                        <div className="h-4 w-48 bg-slate-200 rounded" />
                        <div className="h-3 w-32 bg-slate-200 rounded" />
                        <div className="h-3 w-40 bg-slate-200 rounded" />
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <div className="h-8 w-24 bg-slate-200 rounded-lg" />
                      <div className="h-8 w-24 bg-slate-200 rounded-lg" />
                      <div className="h-8 w-20 bg-slate-200 rounded-lg" />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2">
                    <div><div className="h-2 w-16 bg-slate-200 rounded mb-1" /><div className="h-3 w-12 bg-slate-200 rounded" /></div>
                    <div><div className="h-2 w-20 bg-slate-200 rounded mb-1" /><div className="h-3 w-14 bg-slate-200 rounded" /></div>
                    <div className="text-right"><div className="h-2 w-12 bg-slate-200 rounded mb-1" /><div className="h-3 w-16 bg-slate-200 rounded" /></div>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex-1 min-w-0"><div className="h-1.5 w-full bg-slate-200 rounded-full" /></div>
                    <div className="h-3 w-24 bg-slate-200 rounded shrink-0" />
                  </div>
                </div>
              ))}
            </div>
          ) : users.length ? (
            <>
              {/* Mobile Compact Card View (< md) */}
              <div className="md:hidden divide-y divide-slate-100">
                {users.map((user) => (
                  <div key={user.uid} className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                          <UserIcon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{user.displayName || user.email || user.uid}</p>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">{user.email}</p>
                          <p className="text-xs text-slate-400 font-mono mt-0.5">ID: {user.customId || user.numericId || "—"} | Group: {user.groupName || "—"}</p>
                        </div>
                      </div>
                      <span className={`shrink-0 text-xs px-2 py-0.5 rounded-full font-medium ${user.role === "admin" ? "bg-purple-50 text-purple-700" : user.role && user.role !== "customer" ? "bg-blue-50 text-blue-700" : "bg-slate-50 text-slate-600"}`}>
                        {ROLE_LABELS[user.role] || user.role || "Customer"}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Balance</span>
                        <span className="font-semibold text-slate-900 tabular-nums">${formatMoney(user.availableBalance || 0)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Status</span>
                        <span className={`inline-flex items-center gap-1 font-medium ${user.accountStatus === "active" ? "text-emerald-700" : "text-slate-500"}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${user.accountStatus === "active" ? "bg-emerald-500" : "bg-slate-400"}`} />
                          {user.accountStatus || "active"}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Role</span>
                        <span className="font-medium text-slate-700">{ROLE_LABELS[user.role] || user.role || "Customer"}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {canManageBalance && (
                          <input
                            type="number" step="0.01"
                            defaultValue={Number(user.availableBalance || 0)}
                            className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm w-24 bg-white"
                            onBlur={(e) => { const v = e.target.value; if (Number(v) !== Number(user.availableBalance || 0)) updateUser(user.uid, { availableBalance: v }); }}
                          />
                        )}
                        <select
                          defaultValue={user.accountStatus || "active"}
                          onChange={(e) => updateUser(user.uid, { accountStatus: e.target.value })}
                          className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm bg-white"
                          disabled={!canManageBalance}
                        >
                          <option value="active">active</option>
                          <option value="frozen">frozen</option>
                        </select>
                      </div>
                      <button onClick={() => openEditModal(user)}
                        className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 flex items-center gap-1">
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Tablet & Desktop Table View (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3 font-semibold">User</th>
                      <th className="px-4 py-3 font-semibold">Email</th>
                      <th className="px-4 py-3 font-semibold">ID / Group</th>
                      <th className="px-4 py-3 font-semibold">Role</th>
                      <th className="px-4 py-3 font-semibold">Balance</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((user) => (
                      <tr key={user.uid} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                              <UserIcon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">{user.displayName || user.email || user.uid}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-700 truncate max-w-xs">{user.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-xs text-slate-400 font-mono">ID: {user.customId || user.numericId || "—"}</p>
                          <p className="text-xs text-slate-400 font-mono">Group: {user.groupName || "—"}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${user.role === "admin" ? "bg-purple-50 text-purple-700" : user.role && user.role !== "customer" ? "bg-blue-50 text-blue-700" : "bg-slate-50 text-slate-600"}`}>
                            {ROLE_LABELS[user.role] || user.role || "Customer"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-mono text-sm text-slate-800 tabular-nums">${formatMoney(user.availableBalance || 0)}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${user.accountStatus === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-50 text-slate-600"}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${user.accountStatus === "active" ? "bg-emerald-500" : "bg-slate-400"}`} />
                            {user.accountStatus || "active"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            <button onClick={() => openEditModal(user)}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 flex items-center gap-1">
                              <Edit3 className="h-3.5 w-3.5" /> Edit
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 sm:gap-6">
                <p className="text-xs sm:text-sm text-slate-500 tabular-nums shrink-0">
                  Showing {Math.min((page - 1) * ITEMS_PER_PAGE + 1, totalUsers)}–{Math.min(page * ITEMS_PER_PAGE, totalUsers)} of {totalUsers.toLocaleString()} users
                </p>
                {totalPages > 1 && (
                  <Pagination page={page} totalPages={totalPages} onPageChange={goToPage} />
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="text-slate-500">No users found.</p>
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-slate-200">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Create User Account</h3>
              <button onClick={() => { setShowCreateModal(false); setCreateForm({ email: "", password: "", displayName: "", confirmPassword: "", groupName: "" }); }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-4">
              <InputField label="Full Name" value={createForm.displayName} onChange={(v) => setCreateForm((p) => ({ ...p, displayName: v }))} placeholder="e.g. John Doe" required={false} />
              <InputField label="Group Name *" value={createForm.groupName} onChange={(v) => setCreateForm((p) => ({ ...p, groupName: v }))} placeholder="e.g. Marketing Team" />
              <InputField label="Email *" value={createForm.email} onChange={(v) => setCreateForm((p) => ({ ...p, email: v }))} placeholder="user@example.com" type="email" />
              <InputField label="Password *" value={createForm.password} onChange={(v) => setCreateForm((p) => ({ ...p, password: v }))} placeholder="At least 6 characters" type="password" />
              <InputField label="Confirm Password *" value={createForm.confirmPassword} onChange={(v) => setCreateForm((p) => ({ ...p, confirmPassword: v }))} placeholder="Confirm password" type="password" />
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => { setShowCreateModal(false); setCreateForm({ email: "", password: "", displayName: "", confirmPassword: "", groupName: "" }); }}
                  className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50">Cancel</button>
                <button type="submit" disabled={saving}
                  className="flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity disabled:opacity-50 hover:opacity-90"
                  style={{ backgroundColor: "#F48E2B" }}>{saving ? "Creating..." : "Create Account"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="mb-5 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Edit User: {editingUser.displayName || editingUser.email}
                <span className="ml-2 text-sm font-normal text-slate-400">{editingUser?.customId || `#${editForm.numericId}`}</span>
              </h3>
              <button onClick={() => setEditingUser(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <InputField label="Display Name" value={editForm.displayName} onChange={(v) => setEditForm((p) => ({ ...p, displayName: v }))} />
                <InputField label="Group Name" value={editForm.groupName} onChange={(v) => setEditForm((p) => ({ ...p, groupName: v }))} placeholder="e.g. Marketing Team" />
              </div>
              <InputField label="Email" value={editForm.email} onChange={(v) => setEditForm((p) => ({ ...p, email: v }))} disabled />

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">Role</label>
                  <select value={editForm.role} onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value }))}
                    disabled={!isAdmin}
                    className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary">
                    {roleOptions.map(({ key, label }) => (
                      <option key={key} value={key}>{label}</option>
                    ))}
                  </select>
                </div>
                <InputField label="New Password (leave blank to keep)" value={editForm.password} onChange={(v) => setEditForm((p) => ({ ...p, password: v }))} placeholder="Optional" type="password" />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <InputField label="Available Balance (USD)" value={editForm.availableBalance} onChange={(v) => setEditForm((p) => ({ ...p, availableBalance: v }))} type="number" />
                <InputField label="Dollar Rate (BDT per 1 USD)" value={editForm.dollarRate} onChange={(v) => setEditForm((p) => ({ ...p, dollarRate: v }))} placeholder="Global default: 129" type="number" />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">Account Status</label>
                <select value={editForm.accountStatus} onChange={(e) => setEditForm((p) => ({ ...p, accountStatus: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary">
                  <option value="active">Active</option>
                  <option value="frozen">Frozen</option>
                </select>
              </div>

              <div className="flex gap-3 pt-4 border-t border-slate-200">
                <button onClick={handleDeleteUser} disabled={saving}
                  className="flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50">
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
                <div className="flex-1 flex gap-3">
                  <button onClick={() => setEditingUser(null)}
                    className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50">Cancel</button>
                  <button onClick={handleSaveEdit} disabled={saving}
                    className="flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity disabled:opacity-50 hover:opacity-90 flex items-center justify-center gap-2"
                    style={{ backgroundColor: "#F48E2B" }}>
                    <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function InputField({ label, value, onChange, placeholder, type = "text", disabled = false, required }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>
      <input type={type} required={required !== false} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} disabled={disabled}
        className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary disabled:bg-slate-50 disabled:text-slate-400" />
    </div>
  );
}