"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { Plus, Pencil, Trash2, X } from "lucide-react";
import Swal from "sweetalert2";

function slugify(s) {
  return String(s || "").toLowerCase().trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

export default function AdminHelpCenterCategoriesPage() {
  const { user } = useAuth();
  const uid = user?.uid;
  const headers = { "x-user-id": uid || "" };

  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "", slug: "", description: "", displayOrder: 0, isActive: true });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const res = await fetch("/api/admin/help-center/categories", { headers, cache: "no-store" });
      const data = await res.json();
      if (data.success) setCategories(data.categories || []);
    } catch {}
    finally { setLoading(false); }
  }, [uid]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: "", slug: "", description: "", displayOrder: 0, isActive: true });
    setModalOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setForm({ name: c.name || "", slug: c.slug || "", description: c.description || "", displayOrder: c.displayOrder || 0, isActive: c.isActive !== false });
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      Swal.fire("Required", "Name is required.", "warning");
      return;
    }
    setSaving(true);
    try {
      const payload = { ...form, slug: form.slug ? slugify(form.slug) : slugify(form.name), callerUid: uid };
      let res;
      if (editing) {
        res = await fetch(`/api/admin/help-center/categories/${editing._id}`, {
          method: "PUT",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        res = await fetch("/api/admin/help-center/categories", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed");
      setModalOpen(false);
      load();
    } catch (e) {
      Swal.fire("Error", e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c) => {
    const r = await Swal.fire({ title: "Delete category?", text: c.name, icon: "warning", showCancelButton: true, confirmButtonColor: "#dc2626" });
    if (!r.isConfirmed) return;
    try {
      const res = await fetch(`/api/admin/help-center/categories/${c._id}`, {
        method: "DELETE",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ callerUid: uid }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed");
      load();
    } catch (e) {
      Swal.fire("Error", e.message, "error");
    }
  };

  const activeVariant = (isActive) =>
    isActive ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-600";

  return (
    <div>
      {/* Page header — stacks on mobile, row on sm+ */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 sm:text-3xl">Categories</h1>
          <p className="text-sm text-slate-500">Manage help center categories.</p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#F48E2B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#D97706]"
        >
          <Plus size={16} /> Create Category
        </button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 text-center text-slate-500">Loading categories...</div>
      ) : categories.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 text-center text-slate-500">No categories found.</div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          {/* Mobile Compact Card View (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {categories.map((c) => (
              <article key={c._id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-slate-900" title={c.name}>
                      {c.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 truncate" title={c.slug}>
                      {c.slug || "—"}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600 line-clamp-2">{c.description || "—"}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => openEdit(c)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Edit category">
                      <Pencil size={16} />
                    </button>
                    <button onClick={() => handleDelete(c)} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50" title="Delete category">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Order</span>
                    <span className="font-medium text-slate-700 tabular-nums">{c.displayOrder}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Status</span>
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${activeVariant(c.isActive)}`}>
                      {c.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {/* Tablet & Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left">
              <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap sm:text-sm sm:px-4 sm:py-2.5">
                <tr>
                  <th className="px-3 py-2 text-left sm:px-4 sm:py-3">Name</th>
                  <th className="px-3 py-2 text-left sm:px-4 sm:py-3">Slug</th>
                  <th className="px-3 py-2 text-left sm:px-4 sm:py-3">Description</th>
                  <th className="px-3 py-2 text-left sm:px-4 sm:py-3">Order</th>
                  <th className="px-3 py-2 text-left sm:px-4 sm:py-3">Active</th>
                  <th className="px-3 py-2 text-left sm:px-4 sm:py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.map((c) => (
                  <tr key={c._id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium text-slate-900 text-xs sm:text-sm sm:px-4 sm:py-3">{c.name}</td>
                    <td className="px-3 py-2.5 text-slate-600 text-xs sm:text-sm sm:px-4 sm:py-3 font-mono">{c.slug || "—"}</td>
                    <td className="px-3 py-2.5 text-slate-600 text-xs sm:text-sm sm:px-4 sm:py-3">{c.description || "—"}</td>
                    <td className="px-3 py-2.5 text-slate-600 text-xs sm:text-sm sm:px-4 sm:py-3 tabular-nums">{c.displayOrder}</td>
                    <td className="px-3 py-2.5 sm:px-4 sm:py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${activeVariant(c.isActive)}`}>
                        {c.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 sm:px-4 sm:py-3">
                      <div className="flex items-center gap-1">
                        <button onClick={() => openEdit(c)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Edit">
                          <Pencil size={16} />
                        </button>
                        <button onClick={() => handleDelete(c)} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50" title="Delete">
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 sm:p-6">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 sm:p-8 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">{editing ? "Edit Category" : "Create Category"}</h2>
              <button onClick={() => setModalOpen(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
            </div>
            <div className="space-y-4 sm:space-y-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5 sm:mb-2">Name</label>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-secondary/30" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5 sm:mb-2">Slug</label>
                <input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-secondary/30" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5 sm:mb-2">Description</label>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-secondary/30" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5 sm:mb-2">Display Order</label>
                <input type="number" value={form.displayOrder} onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })} className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-secondary/30" />
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} id="isActive" className="rounded border-slate-200 text-secondary focus:ring-secondary" />
                <label htmlFor="isActive" className="text-sm text-slate-700">Active</label>
              </div>
            </div>
            <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row justify-end gap-2">
              <button onClick={() => setModalOpen(false)} className="w-full sm:w-auto rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                Cancel
              </button>
              <button disabled={saving} onClick={handleSave} className="w-full sm:w-auto rounded-xl bg-[#F48E2B] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#D97706] disabled:opacity-50">
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
