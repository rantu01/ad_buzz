"use client";
import { HighlightedName, HighlightedGroupNo } from "@/app/Component/UserIdentity";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import { Megaphone, Search, UserPlus, UserMinus, Activity, ExternalLink } from "lucide-react";
import {
  Card, EmptyState, ErrorState, StatusPill, SkeletonRow, formatDate, formatMoney,
} from "@/app/Component/Advertising/ui";
import { SearchInput, RefreshButton } from "@/app/Component/Advertising/controls";
import { useAdvertisingData, useAdvertisingAction } from "@/app/Component/Advertising/useAdvertising";

export default function AdminAdAccountsPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [customer, setCustomer] = useState("all");
  const [selected, setSelected] = useState(null);
  const [assignFor, setAssignFor] = useState(null);
  const [customerUid, setCustomerUid] = useState("");
  const [busy, setBusy] = useState(false);

  const accountsQ = useAdvertisingData("/api/admin/advertising/accounts?limit=500");
  const metaQ = useAdvertisingData("/api/admin/advertising/assignments");
  const accounts = useMemo(() => accountsQ.data?.accounts || [], [accountsQ.data]);
  const customers = metaQ.data?.customers || [];
  const action = useAdvertisingAction();

  const filtered = useMemo(() => accounts.filter((a) => {
    if (status !== "all" && String(a.statusLabel || "").toLowerCase() !== status.toLowerCase()) return false;
    if (customer !== "all" && String(a.uid || "") !== customer) return false;
    if (q && ![a.name, a.metaAccountId, a.email, a.localName].some((v) => String(v || "").toLowerCase().includes(q.toLowerCase()))) return false;
    return true;
  }), [accounts, status, customer, q]);

  const submitAssignment = async () => {
    if (!customerUid || !assignFor) return;
    setBusy(true);
    const res = await action("/api/admin/advertising/assignments", {
      method: "POST",
      body: JSON.stringify({ uid: customerUid, metaAccountId: assignFor.metaAccountId }),
    });
    setBusy(false);
    if (res.ok) {
      await Swal.fire({ icon: "success", title: "Account assigned", timer: 1200, showConfirmButton: false });
      setAssignFor(null); setCustomerUid("");
      accountsQ.reload(); metaQ.reload();
    } else {
      await Swal.fire({ icon: "error", title: "Assignment failed", text: res.data?.message });
    }
  };

  const removeAssignment = async (assignment) => {
    const confirm = await Swal.fire({
      title: "Remove assignment?",
      text: "The Meta account and all existing records remain untouched; only this advertising assignment is removed.",
      icon: "warning", showCancelButton: true, confirmButtonColor: "#ef4444",
    });
    if (!confirm.isConfirmed) return;
    const res = await action(`/api/admin/advertising/assignments?id=${encodeURIComponent(assignment.id)}`, { method: "DELETE" });
    if (res.ok) { accountsQ.reload(); metaQ.reload(); setSelected(null); }
    else await Swal.fire({ icon: "error", title: "Failed", text: res.data?.message });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Ad Accounts</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Ad Account Management</h1>
        </div>
        <RefreshButton loading={accountsQ.loading} onClick={accountsQ.reload} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-3">
          <div className="w-52"><SearchInput value={q} onChange={setQ} placeholder="Search name or Meta ID" /></div>
          <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="disabled">Disabled</option>
          </select>
          <select aria-label="Filter by customer" value={customer} onChange={(e) => setCustomer(e.target.value)} className="h-8 max-w-[200px] rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
            <option value="all">All customers</option>
            {customers.map((c) => <option key={c.uid} value={c.uid}>{c.displayName}</option>)}
          </select>
          <select aria-label="Filter by platform" defaultValue="meta" className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600">
            <option value="meta">Meta (Facebook / Instagram)</option>
          </select>
          <span className="ml-auto text-[10px] text-slate-400">{filtered.length} accounts</span>
        </div>

        {accountsQ.error && !accounts.length ? <ErrorState message={accountsQ.error} onRetry={accountsQ.reload} /> : null}
        {accountsQ.loading && !accountsQ.data ? (
          <div className="divide-y divide-slate-100">
            {[0, 1, 2, 3, 4, 5].map((i) => <SkeletonRow key={i} count={8} />)}
          </div>
        ) : null}
        {!accountsQ.loading && !accounts.length ? <EmptyState icon={Megaphone} title="No ad accounts available" message="Fetch accounts from Meta Integration first." /> : null}
        {filtered.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left">
              <thead><tr className="border-b border-slate-200 bg-slate-50/70 text-[10px] uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2.5">Account</th><th className="px-3 py-2.5">Meta ID</th><th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Health</th><th className="px-3 py-2.5">Customer</th><th className="px-3 py-2.5 text-right">Spend cap</th>
                <th className="px-3 py-2.5 text-right">Spent</th><th className="px-3 py-2.5">Actions</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((a) => (
                  <tr key={a.id} className="text-[11px] text-slate-700 hover:bg-slate-50/60">
                    <td className="px-3 py-2.5 font-medium text-slate-800">{a.name}</td>
                    <td className="px-3 py-2.5 font-mono text-[10px] text-slate-500">{String(a.metaAccountId || "").replace(/^act_/, "")}</td>
                    <td className="px-3 py-2.5"><StatusPill status={a.statusLabel || a.status} /></td>
                    <td className="px-3 py-2.5"><StatusPill status={a.health} /></td>
                    <td className="px-3 py-2.5">{a.uid ? <HighlightedName name={customers.find((c) => c.uid === a.uid)?.displayName || a.email || a.uid} className="text-[11px] leading-4" /> : <span className="text-slate-400">Unassigned</span>}</td>
                    <td className="px-3 py-2.5 text-right">{a.spendCap == null ? "—" : formatMoney(a.spendCap, a.currency)}</td>
                    <td className="px-3 py-2.5 text-right">{a.amountSpent == null ? "—" : formatMoney(a.amountSpent, a.currency)}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <button onClick={() => setSelected(a)} className="rounded p-1 text-slate-500 hover:bg-slate-100" title="View details"><Activity size={14} /></button>
                        <button onClick={() => setAssignFor(a)} className="rounded p-1 text-slate-500 hover:bg-slate-100" title="Assign to customer"><UserPlus size={14} /></button>
                        <Link href={`/admin/advertising/campaigns?accountId=${encodeURIComponent(a.metaAccountId)}`} className="rounded p-1 text-slate-500 hover:bg-slate-100" title="View campaigns"><ExternalLink size={14} /></Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selected && (
        <Card title={`Account details · ${selected.name}`} icon={Megaphone} action={<button onClick={() => setSelected(null)} className="text-[11px] text-slate-400 hover:text-slate-700">Close</button>}>
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Meta Account ID", String(selected.metaAccountId || "").replace(/^act_/, "")],
              ["Status", selected.statusLabel], ["Health", selected.health], ["Currency", selected.currency],
              ["Spend cap", selected.spendCap == null ? "—" : formatMoney(selected.spendCap, selected.currency)],
              ["Amount spent", selected.amountSpent == null ? "—" : formatMoney(selected.amountSpent, selected.currency)],
              ["Credit", selected.credit == null ? "Unavailable" : formatMoney(selected.credit, selected.currency)],
              ["Last synced", formatDate(selected.lastSyncedAt, true)],
              ["Sync status", selected.syncStatus || "—"], ["Assignment source", selected.assignmentSource],
              ["Assigned customer", selected.uid || "Unassigned"], ["Disable reason", selected.disableReason || "—"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-slate-100 p-3">
                <p className="text-[10px] text-slate-400">{label}</p>
                <p className="mt-1 truncate text-[12px] font-medium text-slate-800">{value ?? "—"}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-slate-100 px-4 py-3">
            <Link href={`/admin/advertising/campaigns?accountId=${encodeURIComponent(selected.metaAccountId)}`} className="rounded-lg bg-orange-500 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-orange-600">View campaigns</Link>
            <Link href={`/admin/advertising/performance?accountId=${encodeURIComponent(selected.metaAccountId)}`} className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50">View performance</Link>
            {(selected.assignments || []).map((a) => (
              <button key={a.id} onClick={() => removeAssignment(a)} className="inline-flex items-center gap-1 rounded-lg border border-red-100 bg-red-50 px-3 py-1.5 text-[11px] font-medium text-red-600 hover:bg-red-100"><UserMinus size={13} /> Remove {a.customerName}</button>
            ))}
          </div>
        </Card>
      )}

      {assignFor && (
        <Card title={`Assign ${assignFor.name}`} icon={UserPlus}>
          <div className="flex flex-wrap items-end gap-3 p-4">
            <label className="flex-1">
              <span className="mb-1 block text-[10px] font-medium text-slate-500">Customer</span>
              <select value={customerUid} onChange={(e) => setCustomerUid(e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-[12px] text-slate-700">
                <option value="">Select a customer</option>
                {customers.map((c) => <option key={c.uid} value={c.uid}>{c.displayName} ({c.email})</option>)}
              </select>
            </label>
            <button disabled={!customerUid || busy} onClick={submitAssignment} className="h-9 rounded-lg bg-orange-500 px-4 text-[11px] font-semibold text-white hover:bg-orange-600 disabled:opacity-50">{busy ? "Saving…" : "Assign account"}</button>
            <button onClick={() => setAssignFor(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-[11px] font-medium text-slate-600">Cancel</button>
          </div>
          <p className="border-t border-slate-100 px-4 py-2.5 text-[10px] text-slate-400">Assignments are stored in an isolated advertising collection. Existing customer, wallet and financial records are never modified.</p>
        </Card>
      )}
    </div>
  );
}
