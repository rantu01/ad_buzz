"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useAdmin } from "../components/AdminProvider";
import { adminJson } from "@/lib/adminFetch";
import { hasSectionPermission } from "@/lib/permissions";
import { AlertCircle, Loader2, Plus, Pencil, Trash2 } from "lucide-react";
import Swal from "sweetalert2";

export default function AdminProductTypesPage() {
  const { user } = useAuth();
  const { profile, access } = useAdmin();
  const role = profile?.role || "customer";

  // Section-based permissions
  const canRead = hasSectionPermission(role, "product_types", "read", access?.permissions);
  const canCreate = hasSectionPermission(role, "product_types", "create", access?.permissions);
  const canUpdate = hasSectionPermission(role, "product_types", "update", access?.permissions);
  const canDelete = hasSectionPermission(role, "product_types", "delete", access?.permissions);

  // Page visibility: require product_types_read
  if (!canRead) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <p className="text-lg font-semibold text-slate-700">Access Denied</p>
          <p className="mt-2 text-sm text-slate-500">You do not have permission to view Product Types.</p>
        </div>
      </div>
    );
  }

  const [productTypes, setProductTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const dialogRef = useRef(null);
  const nameRef = useRef(null);
  const enabledCount = productTypes.filter((productType) => productType.status === "active").length;
  const disabledCount = productTypes.length - enabledCount;

  const loadProductTypes = useCallback(async () => {
    if (!user?.uid) return;
    setLoading(true);
    setError("");
    try {
      const { ok, data } = await adminJson("/api/admin/product-types", {}, user);
      if (!ok || !data.success) throw new Error(data.message || "Unable to load product types.");
      setProductTypes(data.productTypes || []);
    } catch (loadError) {
      setError(loadError.message || "Unable to load product types.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadProductTypes(); }, [loadProductTypes]);
  useEffect(() => {
    if (editing && !dialogRef.current?.open) {
      dialogRef.current?.showModal();
      nameRef.current?.focus();
    }
  }, [editing]);

  const closeEditor = () => {
    dialogRef.current?.close();
    setEditing(null);
  };

  const saveProductType = async (event) => {
    event.preventDefault();
    if (!editing || saving) return;
    setSaving(true);
    setError("");
    try {
      const { ok, data } = await adminJson("/api/admin/product-types", {
        method: editing.id ? "PUT" : "POST",
        body: JSON.stringify({
          ...(editing.id ? { id: editing.id } : {}),
          name: editing.name.trim(),
          status: editing.status,
        }),
      }, user);
      if (!ok || !data.success) throw new Error(data.message || "Unable to save product type.");
      closeEditor();
      await loadProductTypes();
    } catch (saveError) {
      setError(saveError.message || "Unable to save product type.");
    } finally {
      setSaving(false);
    }
  };

  const deleteProductType = async (productType) => {
    const confirmation = await Swal.fire({
      title: `Delete ${productType.name}?`,
      text: "Existing requests will keep their saved product type. Customers will no longer be able to select it.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Delete product type",
      cancelButtonText: "Keep product type",
      confirmButtonColor: "#E24B0B",
      focusCancel: true,
      reverseButtons: true,
    });
    if (!confirmation.isConfirmed) return;
    setDeletingId(productType.id);
    try {
      const { ok, data } = await adminJson(`/api/admin/product-types?id=${encodeURIComponent(productType.id)}`, {
        method: "DELETE",
      }, user);
      if (!ok || !data.success) throw new Error(data.message || "Unable to delete product type.");
      await loadProductTypes();
    } catch (deleteError) {
      setError(deleteError.message || "Unable to delete product type.");
    } finally {
      setDeletingId("");
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="mb-1 text-xl font-semibold sm:text-2xl text-slate-900">Product Type Management</h1>
          <p className="text-sm text-slate-500">Manage the product types available in customer ad account requests.</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setEditing({ name: "", status: "active" })}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 sm:px-4 sm:py-2.5"
          >
            <Plus size={14} aria-hidden="true" /> Add product type
          </button>
        )}
      </header>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          { label: "Total Product Types", count: productTypes.length, tone: "text-slate-900" },
          { label: "Enabled", count: enabledCount, tone: "text-emerald-600" },
          { label: "Disabled", count: disabledCount, tone: "text-slate-500" },
        ].map((card) => (
          <div key={card.label} className="group relative overflow-hidden bg-white rounded-xl sm:rounded-2xl border border-slate-200/90 p-3 sm:p-4 lg:p-5 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-[13px] lg:text-sm font-semibold uppercase tracking-wide text-slate-500 leading-tight">
                  {card.label}
                </p>
              </div>
            </div>
            <div className="mt-2 sm:mt-3">
              <p className={`text-base sm:text-xl lg:text-2xl font-bold tracking-tight tabular-nums break-words ${card.tone}`}>
                {card.count}
              </p>
            </div>
          </div>
        ))}
      </div>

      {error && (
        <div className="flex flex-wrap items-start gap-2 sm:gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">{error}</div>
          <button type="button" onClick={loadProductTypes} className="shrink-0 min-h-[36px] rounded-lg border border-rose-300 px-3 font-semibold hover:bg-white">
            Retry
          </button>
        </div>
      )}

      <section aria-label="Product types" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-slate-100 bg-slate-50/70 px-5 sm:px-6 py-4 sm:py-5">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">Configured product types</h2>
            <p className="mt-0.5 text-xs text-slate-500">{productTypes.length} product type{productTypes.length === 1 ? "" : "s"}</p>
          </div>
        </div>

        {/* Mobile: responsive cards (< md) — every product type field is visible without a table scroll. */}
        <div className="md:hidden divide-y divide-slate-100">
          {loading && productTypes.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500" role="status">
              <Loader2 size={16} className="mr-2 animate-spin" aria-hidden="true" />
              Loading product types…
            </div>
          ) : productTypes.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="font-semibold text-slate-800">No product types configured</p>
              <p className="mt-1 text-sm text-slate-500">Add a product type to make it available in the customer request form.</p>
            </div>
          ) : (
            productTypes.map((productType) => (
              <article key={productType.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-slate-900" title={productType.name}>
                      {productType.name}
                    </p>
                    <span className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${productType.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {productType.status === "active" ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {canUpdate && (
                      <button
                        type="button"
                        onClick={() => setEditing({ id: productType.id, name: productType.name, status: productType.status })}
                        className="min-h-[36px] shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
                      >
                        <Pencil size={12} className="mr-1" aria-hidden="true" /> Edit
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => deleteProductType(productType)}
                        disabled={deletingId === productType.id}
                        className="min-h-[36px] shrink-0 rounded-lg border border-rose-200 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:opacity-60"
                      >
                        {deletingId === productType.id ? (
                          <Loader2 size={12} className="mr-1 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 size={12} className="mr-1" aria-hidden="true" />
                        )}
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))
          )}
        </div>

        {/* Tablet & Desktop: semantic table inside a horizontal-scroll wrapper (md+). */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-xs sm:text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/70">
              <tr>
                <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500">Product type</th>
                <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500">Status</th>
                <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-right text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && productTypes.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 sm:px-5 py-10 text-center text-xs text-slate-500" role="status">
                    <Loader2 size={16} className="mr-2 animate-spin" aria-hidden="true" /> Loading product types…
                  </td>
                </tr>
              ) : productTypes.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 sm:px-5 py-12 text-center text-sm">
                    <p className="font-semibold text-slate-800">No product types configured</p>
                    <p className="mt-1 text-xs text-slate-500">Add a product type to make it available in the customer request form.</p>
                  </td>
                </tr>
              ) : (
                productTypes.map((productType) => (
                  <tr key={productType.id}>
                    <td className="px-4 sm:px-5 py-3.5 sm:py-4 font-medium text-slate-800">{productType.name}</td>
                    <td className="px-4 sm:px-5 py-3.5 sm:py-4">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${productType.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {productType.status === "active" ? "Enabled" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-4 sm:px-5 py-3.5 sm:py-4">
                      <div className="flex justify-end gap-2">
                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => setEditing({ id: productType.id, name: productType.name, status: productType.status })}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
                          >
                            <Pencil size={14} aria-hidden="true" /> Edit
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => deleteProductType(productType)}
                            disabled={deletingId === productType.id}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:opacity-60"
                          >
                            {deletingId === productType.id ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <dialog
        ref={dialogRef}
        onClose={() => setEditing(null)}
        aria-labelledby="product-type-editor-title"
        className="fixed left-1/2 top-1/2 m-0 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
      >
        {editing && (
          <form onSubmit={saveProductType} className="space-y-5 p-6">
            <div>
              <h2 id="product-type-editor-title" className="text-lg font-semibold">{editing.id ? "Edit product type" : "Add product type"}</h2>
              <p className="mt-1 text-sm text-slate-500">Only enabled product types appear in the customer form.</p>
            </div>
            <div>
              <label htmlFor="product-type-name" className="mb-1.5 block text-sm font-medium text-slate-700">Product type name</label>
              <input
                ref={nameRef}
                id="product-type-name"
                required
                maxLength={120}
                value={editing.name}
                onChange={(event) => setEditing((current) => ({ ...current, name: event.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
            </div>
            <div>
              <label htmlFor="product-type-status" className="mb-1.5 block text-sm font-medium text-slate-700">Status</label>
              <select
                id="product-type-status"
                value={editing.status}
                onChange={(event) => setEditing((current) => ({ ...current, status: event.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              >
                <option value="active">Enabled</option>
                <option value="inactive">Disabled</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={closeEditor} className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={saving} aria-busy={saving} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60">
                {saving && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
                {saving ? "Saving…" : editing.id ? "Save product type" : "Add product type"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
