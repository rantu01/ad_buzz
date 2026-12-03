"use client";

import React, { useState } from "react";
import Swal from "sweetalert2";
import { Activity, ChevronLeft, ChevronRight, AlertCircle } from "lucide-react";
import { Card, EmptyState, ErrorState, StatusPill, formatDate } from "@/app/Component/Advertising/ui";
import { SearchInput, RefreshButton } from "@/app/Component/Advertising/controls";
import { useAdvertisingData, useDebouncedValue } from "@/app/Component/Advertising/useAdvertising";

export default function AdminSyncLogsPage() {
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q);
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({ q: debouncedQ, type, status, from, to, page: String(page), limit: "20" }).toString();
  const { data, loading, error, reload } = useAdvertisingData(`/api/admin/advertising/sync-logs?${query}`);
  const logs = data?.logs || [];

  const inspect = (log) => Swal.fire({
    title: "Sync log details",
    html: `<div class="text-left text-xs space-y-2"><p><b>Type:</b> ${String(log.type || "")}</p><p><b>Scope:</b> ${String(log.scope || "")}</p><p><b>Account:</b> ${String(log.metaAccountId || "—")}</p><p><b>Started:</b> ${formatDate(log.startedAt, true)}</p><p><b>Completed:</b> ${formatDate(log.completedAt, true)}</p><p><b>Records:</b> ${log.recordsFetched || 0}</p><p><b>Duration:</b> ${log.durationMs || 0} ms</p><pre class="whitespace-pre-wrap rounded bg-slate-50 p-2 text-[11px]">${String(log.error || "No error details").replace(/[<>&]/g, "")}</pre></div>`,
    width: 560,
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Sync Logs</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Meta Sync Logs</h1>
        </div>
        <RefreshButton loading={loading} onClick={reload} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-3">
          <div className="w-48"><SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search logs" /></div>
          <select aria-label="Log type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
            <option value="all">All types</option><option value="sync">Sync</option><option value="campaign_status">Campaign status</option><option value="connection_test">Connection test</option><option value="credential_update">Credential update</option>
          </select>
          <select aria-label="Log status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
            <option value="all">All statuses</option><option value="success">Success</option><option value="error">Error</option>
          </select>
          <input type="date" aria-label="From date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="h-8 rounded-lg border border-slate-200 px-2 text-[11px] text-slate-600" />
          <input type="date" aria-label="To date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="h-8 rounded-lg border border-slate-200 px-2 text-[11px] text-slate-600" />
          <span className="ml-auto text-[10px] text-slate-400">{data?.total ?? 0} entries</span>
        </div>

        {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        {data && !logs.length ? <EmptyState icon={Activity} title="No sync logs" message="Meta fetches, connection tests and campaign actions will appear here." /> : null}
        {logs.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left">
              <thead><tr className="border-b border-slate-200 bg-slate-50/70 text-[10px] uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2.5">Type</th><th className="px-3 py-2.5">Account</th><th className="px-3 py-2.5">Scope</th>
                <th className="px-3 py-2.5">Started</th><th className="px-3 py-2.5">Completed</th><th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Records</th><th className="px-3 py-2.5" />
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l._id} className="text-[11px] text-slate-700 hover:bg-slate-50/60">
                    <td className="px-3 py-2.5 font-medium capitalize">{String(l.type).replace(/_/g, " ")}</td>
                    <td className="px-3 py-2.5 font-mono text-[10px] text-slate-500">{l.metaAccountId ? String(l.metaAccountId).replace(/^act_/, "") : "—"}</td>
                    <td className="px-3 py-2.5 capitalize">{l.scope || "—"}{l.customerLabel ? ` · ${l.customerLabel}` : ""}</td>
                    <td className="px-3 py-2.5">{formatDate(l.startedAt, true)}</td>
                    <td className="px-3 py-2.5">{formatDate(l.completedAt, true)}</td>
                    <td className="px-3 py-2.5"><StatusPill status={l.status} /></td>
                    <td className="px-3 py-2.5 text-right">{l.recordsFetched || 0}</td>
                    <td className="px-3 py-2.5">{l.error && <button onClick={() => inspect(l)} className="rounded p-1 text-red-500 hover:bg-red-50" title="Inspect error"><AlertCircle size={14} /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-[10px] text-slate-500">
            <span>Page {data.page} of {data.totalPages}</span>
            <div className="flex items-center gap-1">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-40"><ChevronLeft size={14} /></button>
              <button disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-40"><ChevronRight size={14} /></button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
