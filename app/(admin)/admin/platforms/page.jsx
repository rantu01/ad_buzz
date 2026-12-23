"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useAdmin } from "../components/AdminProvider";
import { adminJson } from "@/lib/adminFetch";
import { hasSectionPermission } from "@/lib/permissions";
import { AlertCircle, Loader2, Plus, Trash2, Pencil } from "lucide-react";
import Swal from "sweetalert2";

export default function AdminPlatformsPage() {
  const { user } = useAuth();
  const { profile, access } = useAdmin();
  const role = profile?.role || "customer";

  // Section-based permissions
  const canRead = hasSectionPermission(role, "platforms", "read", access?.permissions);
  const canCreate = hasSectionPermission(role, "platforms", "create", access?.permissions);
  const canUpdate = hasSectionPermission(role, "platforms", "update", access?.permissions);
  const canDelete = hasSectionPermission(role, "platforms", "delete", access?.permissions);

  // Page visibility: require platforms_read
  if (!canRead) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <p className="text-lg font-semibold text-slate-700">Access Denied</p>
          <p className="mt-2 text-sm text-slate-500">You do not have permission to view Platforms.</p>
        </div>
      </div>
    );
  }

  const [platforms, setPlatforms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [editing, setEditing] = useState(null);
  const dialogRef = useRef(null);
  const nameRef = useRef(null);
  const logoUrl = useCallback((id) => `/api/admin/platforms/${encodeURIComponent(String(id))}/logo`, []);
  const enabledCount = platforms.filter((platform) => platform.status === "active").length;
  const disabledCount = platforms.length - enabledCount;

  const loadPlatforms = useCallback(async () => {
    if (!user?.uid) return;
    setLoading(true);
    setError("");
    try {
      const { ok, data } = await adminJson("/api/admin/platforms", {}, user);
      if (!ok || !data.success) throw new Error(data.message || "Unable to load platforms.");
      setPlatforms(data.platforms || []);
    } catch (loadError) {
      setError(loadError.message || "Unable to load platforms.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadPlatforms(); }, [loadPlatforms]);
  useEffect(() => {
    if (editing && !dialogRef.current?.open) {
      dialogRef.current?.showModal();
      nameRef.current?.focus();
    }
  }, [editing]);
  useEffect(() => {
    return () => {
      if (editing?.logoPreview) {
        URL.revokeObjectURL(editing.logoPreview);
      }
    };
  }, [editing?.logoPreview]);

  const closeEditor = () => {
    dialogRef.current?.close();
    setEditing(null);
  };

  const handleLogoChange = useCallback(
    (event) => {
      const MAX_LOGO_BYTES = 2 * 1024 * 1024;
      const LOGO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      const file = event.target.files?.[0] ?? null;
      setEditing((current) => {
        if (!current) return current;
        if (current.logoPreview) {
          URL.revokeObjectURL(current.logoPreview);
        }
        if (!file) {
          return { ...current, logoFile: null, logoPreview: null, removeLogo: false };
        }
        if (!LOGO_TYPES.includes(file.type)) {
          Swal.fire({
            title: "Invalid logo type",
            text: "Please upload a JPG, PNG, WEBP or GIF image.",
            icon: "error",
            timer: 1500,
            showConfirmButton: false,
          });
          return { ...current, logoFile: null, logoPreview: null };
        }
        if (file.size > MAX_LOGO_BYTES) {
          Swal.fire({
            title: "Logo too large",
            text: "Logo image must be 2 MB or smaller.",
            icon: "error",
            timer: 1500,
            showConfirmButton: false,
          });
          return { ...current, logoFile: null, logoPreview: null };
        }
        return { ...current, logoFile: file, logoPreview: URL.createObjectURL(file) };
      });
    },
    []
  );

  const savePlatform = async (event) => {
    event.preventDefault();
    if (!editing || saving) return;
    setSaving(true);
    setError("");
    const formData = new FormData();
    formData.append("name", editing.name.trim());
    formData.append("status", editing.status);
    if (editing.id) formData.append("id", editing.id);
    if (editing.removeLogo) formData.append("removeLogo", "true");
    if (editing.logoFile) formData.append("file", editing.logoFile);
    const { ok, data } = await adminJson("/api/admin/platforms", {
      method: editing.id ? "PUT" : "POST",
      body: formData,
    }, user).catch((requestError) => ({ ok: false, data: { message: requestError.message } }));

    if (!ok || !data.success) {
      setError(data.message || "Unable to save the platform.");
      setSaving(false);
      return;
    }
    closeEditor();
    await loadPlatforms();
    setSaving(false);
  };

  const deletePlatform = async (platform) => {
    const confirmation = await Swal.fire({
      title: `Delete ${platform.name}?`,
      text: "Existing requests will keep their saved platform name. This platform will no longer be selectable.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Delete platform",
      cancelButtonText: "Keep platform",
      confirmButtonColor: "#E24B0B",
      focusCancel: true,
      reverseButtons: true,
    });
    if (!confirmation.isConfirmed) return;
    setDeletingId(platform.id);
    try {
      const { ok, data } = await adminJson(`/api/admin/platforms?id=${encodeURIComponent(platform.id)}`, {
        method: "DELETE",
      }, user);
      if (!ok || !data.success) throw new Error(data.message || "Unable to delete the platform.");
      await loadPlatforms();
    } catch (deleteError) {
      setError(deleteError.message || "Unable to delete the platform.");
    } finally {
      setDeletingId("");
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="mb-1 text-xl font-semibold sm:text-2xl text-slate-900">Platform Management</h1>
          <p className="text-sm text-slate-500">Manage the platforms available in customer ad account requests.</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setEditing({ name: "", status: "active", logo: null, logoUrl: null, logoFile: null, logoPreview: null, removeLogo: false })}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-amber-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 sm:px-4 sm:py-2.5"
          >
            <Plus size={14} aria-hidden="true" /> Add platform
          </button>
        )}
      </header>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          { label: "Total Platforms", count: platforms.length, tone: "text-slate-900" },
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
          <button type="button" onClick={loadPlatforms} className="shrink-0 min-h-[36px] rounded-lg border border-rose-300 px-3 font-semibold hover:bg-white">
            Retry
          </button>
        </div>
      )}

      <section aria-label="Platforms" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-slate-100 bg-slate-50/70 px-5 sm:px-6 py-4 sm:py-5">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">Configured platforms</h2>
            <p className="mt-0.5 text-xs text-slate-500">{platforms.length} platform{platforms.length === 1 ? "" : "s"}</p>
          </div>
        </div>

        {/* Mobile: responsive cards (< md) — every platform field is visible without a table scroll. */}
        <div className="md:hidden divide-y divide-slate-100">
          {loading && platforms.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500" role="status">
              <Loader2 size={16} className="mr-2 animate-spin" aria-hidden="true" />
              Loading platforms…
            </div>
          ) : platforms.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="font-semibold text-slate-800">No platforms configured</p>
              <p className="mt-1 text-sm text-slate-500">Add a platform to make it available in the customer request form.</p>
            </div>
          ) : (
            platforms.map((platform) => (
              <article key={platform.id} className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {platform.logo && (
                      <img
                        src={logoUrl(platform.id)}
                        alt=""
                        className="h-7 w-7 rounded-md object-cover border border-slate-200 bg-slate-50"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-slate-900" title={platform.name}>
                        {platform.name}
                      </p>
                    <span className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${platform.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {platform.status === "active" ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                    {canUpdate && (
                      <button
                        type="button"
                        onClick={() => setEditing({ id: platform.id, name: platform.name, status: platform.status, logo: platform.logo || null, logoUrl: platform.logo ? logoUrl(platform.id) : null, logoFile: null, logoPreview: null, removeLogo: false })}
                        className="min-h-[36px] shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
                      >
                        <Pencil size={12} className="mr-1" aria-hidden="true" /> Edit
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => deletePlatform(platform)}
                        disabled={deletingId === platform.id}
                        className="min-h-[36px] shrink-0 rounded-lg border border-rose-200 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:opacity-60"
                      >
                        {deletingId === platform.id ? (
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
                <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500">Platform</th>
                <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500">Status</th>
                <th scope="col" className="px-4 sm:px-5 py-2.5 sm:py-3 text-right text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && platforms.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 sm:px-5 py-10 text-center text-xs text-slate-500" role="status">
                    <Loader2 size={16} className="mr-2 animate-spin" aria-hidden="true" /> Loading platforms…
                  </td>
                </tr>
              ) : platforms.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 sm:px-5 py-12 text-center text-sm">
                    <p className="font-semibold text-slate-800">No platforms configured</p>
                    <p className="mt-1 text-xs text-slate-500">Add a platform to make it available in the customer request form.</p>
                  </td>
                </tr>
              ) : (
                platforms.map((platform) => (
                  <tr key={platform.id}>
                    <td className="px-4 sm:px-5 py-3.5 sm:py-4">
                      <div className="flex items-center gap-2">
                        {platform.logo && (
                          <img
                            src={logoUrl(platform.id)}
                            alt=""
                            className="h-6 w-6 rounded-md object-cover border border-slate-200 bg-slate-50"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-medium text-slate-800">{platform.name}</span>
                      </div>
                    </td>
                    <td className="px-4 sm:px-5 py-3.5 sm:py-4">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${platform.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {platform.status === "active" ? "Enabled" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-4 sm:px-5 py-3.5 sm:py-4">
                      <div className="flex justify-end gap-2">
                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => setEditing({ id: platform.id, name: platform.name, status: platform.status, logo: platform.logo || null, logoUrl: platform.logo ? logoUrl(platform.id) : null, logoFile: null, logoPreview: null, removeLogo: false })}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"
                          >
                            <Pencil size={14} aria-hidden="true" /> Edit
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => deletePlatform(platform)}
                            disabled={deletingId === platform.id}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700 disabled:opacity-60"
                          >
                            {deletingId === platform.id ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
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
        aria-labelledby="platform-editor-title"
        className="fixed left-1/2 top-1/2 m-0 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
      >
        {editing && (
          <form onSubmit={savePlatform} className="space-y-5 p-6">
            <div>
              <h2 id="platform-editor-title" className="text-lg font-semibold">{editing.id ? "Edit platform" : "Add platform"}</h2>
              <p className="mt-1 text-sm text-slate-500">Only enabled platforms appear in the customer form.</p>
            </div>
            <div>
              <label htmlFor="platform-name" className="mb-1.5 block text-sm font-medium text-slate-700">Platform name</label>
              <input
                ref={nameRef}
                id="platform-name"
                required
                maxLength={120}
                value={editing.name}
                onChange={(event) => setEditing((current) => ({ ...current, name: event.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
            </div>
            <div>
              <label htmlFor="platform-status" className="mb-1.5 block text-sm font-medium text-slate-700">Status</label>
              <select
                id="platform-status"
                value={editing.status}
                onChange={(event) => setEditing((current) => ({ ...current, status: event.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              >
                <option value="active">Enabled</option>
                <option value="inactive">Disabled</option>
              </select>
            </div>
            <div>
              <label htmlFor="platform-logo" className="mb-1.5 block text-sm font-medium text-slate-700">Platform logo</label>
              <input
                id="platform-logo"
                type="file"
                accept="image/jpeg, image/png, image/webp, image/gif"
                onChange={handleLogoChange}
                className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-xl file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
              />
              {editing.logoPreview || editing.logoUrl ? (
                <div className="mt-2 flex flex-col sm:flex-row sm:items-center gap-3">
                  <img
                    src={editing.logoPreview || editing.logoUrl}
                    alt="Logo preview"
                    className="h-16 w-16 rounded-xl object-cover border border-slate-200 bg-slate-50"
                  />
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 truncate" title={editing.logoFile ? editing.logoFile.name : "Current logo"}>
                      {editing.logoFile ? editing.logoFile.name : "Current logo"}
                    </p>
                    {editing.logo && !editing.logoFile && !editing.logoPreview ? (
                      <button
                        type="button"
                        onClick={() =>
                          setEditing((current) => ({
                            ...current,
                            removeLogo: true,
                            logo: null,
                            logoUrl: null,
                            logoPreview: null,
                          }))
                        }
                        className="mt-1 text-[11px] font-semibold text-rose-600 underline hover:text-rose-700"
                      >
                        Remove logo
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <p className="mt-1 text-xs text-slate-400">JPG, PNG, WEBP or GIF. Max 2 MB.</p>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button type="button" onClick={closeEditor} className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={saving} aria-busy={saving} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60">
                {saving && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
                {saving ? "Saving…" : editing.id ? "Save platform" : "Add platform"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
