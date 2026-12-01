"use client";

import React, { useState } from "react";
import Swal from "sweetalert2";
import { Settings, RefreshCw } from "lucide-react";
import { Card, EmptyState } from "@/app/Component/Advertising/ui";
import { useAdvertisingData, useAdvertisingAction } from "@/app/Component/Advertising/useAdvertising";

const DEFAULT = {
  apiVersion: "v22.0", defaultRange: "last_30d", cacheTtlMinutes: 5,
  refreshOnMount: true, maxRequestsPerMinute: 60, errorNotifications: true,
  syncFrequency: "manual", accessNotes: "",
};

export default function AdminAdvertisingSettingsPage() {
  const { data, loading, reload } = useAdvertisingData("/api/admin/advertising/settings");
  const action = useAdvertisingAction();
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const form = draft || { ...DEFAULT, ...(data?.settings || {}) };
  const set = (key, value) => setDraft({ ...form, [key]: value });

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    const res = await action("/api/admin/advertising/settings", { method: "PUT", body: JSON.stringify(form) });
    setSaving(false);
    if (res.ok) { setDraft(null); await Swal.fire({ icon: "success", title: "Settings saved", timer: 1200, showConfirmButton: false }); reload(); }
    else await Swal.fire({ icon: "error", title: "Could not save", text: res.data?.message });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Settings</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Advertising Settings</h1>
        </div>
      </div>

      {loading && !data ? <Card><div className="h-64 animate-pulse rounded bg-slate-50" /></Card> : null}
      {data && (
        <form onSubmit={save} className="space-y-4">
          <Card title="Meta integration configuration" icon={Settings}>
            <div className="grid gap-4 p-4 sm:grid-cols-2">
              <label><span className="mb-1 block text-[10px] font-medium text-slate-500">Graph API version</span>
                <input value={form.apiVersion} onChange={(e) => set("apiVersion", e.target.value)} placeholder="v22.0" className="h-9 w-full rounded-lg border border-slate-200 px-3 text-[12px] outline-none focus:border-orange-400" />
                <span className="mt-1 block text-[9px] text-slate-400">Server-side override via META_API_VERSION takes precedence.</span></label>
              <label><span className="mb-1 block text-[10px] font-medium text-slate-500">Sync frequency</span>
                <select value={form.syncFrequency} onChange={(e) => set("syncFrequency", e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-[12px] text-slate-700">
                  <option value="manual">Manual only (recommended)</option><option value="on-demand">On page load</option><option value="external-cron">External cron (webhook/cron endpoint)</option>
                </select></label>
            </div>
          </Card>

          <Card title="Reporting & refresh" icon={RefreshCw}>
            <div className="grid gap-4 p-4 sm:grid-cols-2">
              <label><span className="mb-1 block text-[10px] font-medium text-slate-500">Default reporting range</span>
                <select value={form.defaultRange} onChange={(e) => set("defaultRange", e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-[12px] text-slate-700">
                  {[["today", "Today"], ["last_7d", "Last 7 days"], ["last_14d", "Last 14 days"], ["last_30d", "Last 30 days"], ["this_month", "This month"], ["last_month", "Last month"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select></label>
              <label><span className="mb-1 block text-[10px] font-medium text-slate-500">Cache TTL (minutes)</span>
                <input type="number" min="1" max="10080" value={form.cacheTtlMinutes} onChange={(e) => set("cacheTtlMinutes", e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-[12px] outline-none focus:border-orange-400" /></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(form.refreshOnMount)} onChange={(e) => set("refreshOnMount", e.target.checked)} className="accent-orange-500" /><span className="text-[11px] text-slate-600">Refresh data when a page first loads</span></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(form.errorNotifications)} onChange={(e) => set("errorNotifications", e.target.checked)} className="accent-orange-500" /><span className="text-[11px] text-slate-600">Notify administrators about sync errors</span></label>
              <label><span className="mb-1 block text-[10px] font-medium text-slate-500">API request limit (per minute)</span>
                <input type="number" min="1" max="1000" value={form.maxRequestsPerMinute} onChange={(e) => set("maxRequestsPerMinute", e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-[12px] outline-none focus:border-orange-400" /></label>
            </div>
          </Card>

          <Card title="Access permissions & notes" icon={Settings}>
            <div className="p-4">
              <textarea rows={4} value={form.accessNotes} onChange={(e) => set("accessNotes", e.target.value)} placeholder="Internal notes about Meta BM access, token ownership and permission scope. Never paste secrets here." className="w-full rounded-lg border border-slate-200 p-3 text-[12px] outline-none focus:border-orange-400" />
              <p className="mt-2 text-[10px] text-slate-400">Per-role access is managed in Roles &amp; Permissions. This module reuses existing permissions; no role records are modified here.</p>
            </div>
          </Card>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="rounded-lg bg-orange-500 px-5 py-2 text-[11px] font-semibold text-white hover:bg-orange-600 disabled:opacity-50">{saving ? "Saving…" : "Save advertising settings"}</button>
          </div>
        </form>
      )}
    </div>
  );
}
