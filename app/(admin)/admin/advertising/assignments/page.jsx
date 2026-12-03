"use client";

import React, { useState } from "react";
import Swal from "sweetalert2";
import { UserPlus, UserMinus, ShieldCheck } from "lucide-react";
import { Card, EmptyState, ErrorState, StatusPill, formatDate } from "@/app/Component/Advertising/ui";
import { SearchInput, RefreshButton } from "@/app/Component/Advertising/controls";
import { useAdvertisingData, useAdvertisingAction, useDebouncedValue } from "@/app/Component/Advertising/useAdvertising";

export default function AdminAssignmentsPage() {
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q);
  const [status, setStatus] = useState("all");
  const [uid, setUid] = useState("");
  const [accountId, setAccountId] = useState("");
  const [busy, setBusy] = useState(false);
  const action = useAdvertisingAction();

  const query = `?q=${encodeURIComponent(debouncedQ)}&status=${status}${uid ? `&uid=${encodeURIComponent(uid)}` : ""}`;
  const { data, loading, error, reload } = useAdvertisingData(`/api/admin/advertising/assignments${query}`);
  const customers = data?.customers || [];
  const accounts = data?.accounts || [];

  const assign = async () => {
    if (!uid || !accountId) return;
    setBusy(true);
    const res = await action("/api/admin/advertising/assignments", { body: JSON.stringify({ uid, metaAccountId: accountId }) });
    setBusy(false);
    if (res.ok) { await Swal.fire({ icon: "success", title: "Account assigned", timer: 1200, showConfirmButton: false }); reload(); }
    else await Swal.fire({ icon: "error", title: "Assignment failed", text: res.data?.message });
  };

  const remove = async (row) => {
    const confirm = await Swal.fire({ title: "Remove assignment?", text: "Only the advertising assignment is removed — Meta accounts and existing records are unchanged.", icon: "warning", showCancelButton: true, confirmButtonColor: "#ef4444" });
    if (!confirm.isConfirmed) return;
    const res = await action(`/api/admin/advertising/assignments?id=${encodeURIComponent(row.id)}`, { method: "DELETE" });
    if (res.ok) reload(); else await Swal.fire({ icon: "error", title: "Failed", text: res.data?.message });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Account Assignments</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Account Assignments</h1>
        </div>
        <RefreshButton loading={loading} onClick={reload} />
      </div>

      <Card title="Assign an ad account to a customer" icon={UserPlus}>
        <div className="flex flex-wrap items-end gap-3 p-4">
          <label className="min-w-[220px] flex-1"><span className="mb-1 block text-[10px] font-medium text-slate-500">Customer</span>
            <select value={uid} onChange={(e) => setUid(e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-[12px] text-slate-700">
              <option value="">Select customer</option>
              {customers.map((c) => <option key={c.uid} value={c.uid}>{c.displayName}{c.email ? ` · ${c.email}` : ""}</option>)}
            </select></label>
          <label className="min-w-[220px] flex-1"><span className="mb-1 block text-[10px] font-medium text-slate-500">Ad account</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-[12px] text-slate-700">
              <option value="">Select ad account</option>
              {accounts.map((a) => <option key={a.metaAccountId} value={a.metaAccountId}>{a.name} · {String(a.metaAccountId).replace(/^act_/, "")}</option>)}
            </select></label>
          <button disabled={!uid || !accountId || busy} onClick={assign} className="h-9 rounded-lg bg-orange-500 px-4 text-[11px] font-semibold text-white hover:bg-orange-600 disabled:opacity-50">{busy ? "Saving…" : "Assign"}</button>
        </div>
        <p className="border-t border-slate-100 px-4 py-2.5 text-[10px] text-slate-400">A customer can only see advertising data for accounts assigned here or in the existing ad-account system. All checks are enforced on the server.</p>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-3">
          <div className="w-52"><SearchInput value={q} onChange={setQ} placeholder="Search customer or account" /></div>
          <select aria-label="Assignment status" value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
            <option value="all">All assignments</option><option value="active">Active</option><option value="inactive">Removed</option>
          </select>
          <select aria-label="Customer filter" value={uid} onChange={(e) => setUid(e.target.value)} className="h-8 max-w-[200px] rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
            <option value="">All customers</option>
            {customers.map((c) => <option key={c.uid} value={c.uid}>{c.displayName}</option>)}
          </select>
        </div>
        {error && !data ? <ErrorState message={error} onRetry={reload} /> : null}
        {data && !data.assignments?.length ? <EmptyState icon={ShieldCheck} title="No assignments found" message="Assign an ad account to a customer using the form above." /> : null}
        {data?.assignments?.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left">
              <thead><tr className="border-b border-slate-200 bg-slate-50/70 text-[10px] uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2.5">Customer</th><th className="px-3 py-2.5">Ad account</th><th className="px-3 py-2.5">Meta ID</th>
                <th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5">Assigned</th><th className="px-3 py-2.5">By</th><th className="px-3 py-2.5" />
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.assignments.map((a) => (
                  <tr key={a.id} className="text-[11px] text-slate-700">
                    <td className="px-3 py-2.5"><p className="font-medium text-slate-800">{a.customerName}</p><p className="text-[9px] text-slate-400">{a.customerEmail || a.uid}</p></td>
                    <td className="px-3 py-2.5">{a.accountName}</td>
                    <td className="px-3 py-2.5 font-mono text-[10px] text-slate-500">{String(a.metaAccountId).replace(/^act_/, "")}</td>
                    <td className="px-3 py-2.5"><StatusPill status={a.active ? "Active" : "Inactive"} /></td>
                    <td className="px-3 py-2.5">{formatDate(a.assignedAt)}</td>
                    <td className="px-3 py-2.5">{a.assignedByName || "—"}</td>
                    <td className="px-3 py-2.5">{a.active && <button onClick={() => remove(a)} className="rounded p-1 text-red-500 hover:bg-red-50" title="Remove assignment"><UserMinus size={14} /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
