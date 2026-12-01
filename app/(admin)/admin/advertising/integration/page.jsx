"use client";

import React, { useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import {
  ShieldCheck, Check, X, AlertTriangle, ExternalLink, Settings,
} from "lucide-react";
import {
  Card, StatusPill, EmptyState, formatDate,
} from "@/app/Component/Advertising/ui";
import { RefreshButton } from "@/app/Component/Advertising/controls";
import { useAdvertisingData, useAdvertisingAction } from "@/app/Component/Advertising/useAdvertising";

export default function AdminMetaIntegrationPage() {
  const { data, loading, error, reload } = useAdvertisingData("/api/admin/advertising/integration");
  const action = useAdvertisingAction();
  const [testing, setTesting] = useState(false);

  const test = async () => {
    setTesting(true);
    const res = await action("/api/admin/advertising/integration/test", {});
    setTesting(false);
    if (res.ok) {
      const c = res.data?.connection;
      await Swal.fire({ icon: c?.connected ? "success" : "warning", title: c?.connected ? "Connected to Meta" : "Connection failed", text: c?.message, timer: c?.connected ? 1400 : 0, showConfirmButton: !c?.connected });
      reload();
    } else await Swal.fire({ icon: "error", title: "Test failed", text: res.data?.message });
  };

  const connection = data?.connection || {};
  const credentials = data?.credentials || {};
  const granted = new Set((data?.grantedPermissions || []).map((p) => String(p).toLowerCase()));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-slate-400">Advertising / Meta Integration</p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-slate-900">Meta Marketing API Integration</h1>
        </div>
        <RefreshButton loading={loading || testing} onClick={test} label={testing ? "Testing…" : "Test connection"} />
      </div>

      {error && !data && <Card><EmptyState title="Integration status unavailable" message={error} /></Card>}

      <Card title="Configuration source" icon={Settings}>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-slate-800">Meta settings are managed only on the existing Meta API Settings page.</p>
            <p className="mt-1 text-[10px] leading-5 text-slate-500">
              The Advertising module reads the same App ID, Business Manager ID and access token through the existing backend service. No credential is stored or entered a second time here.
            </p>
          </div>
          <Link href="/admin/meta-api" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-orange-500 px-4 text-[11px] font-semibold text-white hover:bg-orange-600">
            Open Meta API Settings <ExternalLink size={13} />
          </Link>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Connection status" icon={ShieldCheck}>
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between"><span className="text-[11px] text-slate-500">Status</span><StatusPill status={connection.connected ? "Connected" : "Disconnected"} /></div>
            <div className="flex items-center justify-between"><span className="text-[11px] text-slate-500">Configuration</span><Link href="/admin/meta-api" className="text-[11px] font-medium text-orange-600 hover:underline">/admin/meta-api</Link></div>
            <div className="flex items-center justify-between"><span className="text-[11px] text-slate-500">Identity</span><span className="text-[11px] font-medium text-slate-700">{connection.identity?.name || connection.identity?.id || "—"}</span></div>
            <div className="flex items-center justify-between"><span className="text-[11px] text-slate-500">Token fingerprint</span><span className="font-mono text-[10px] text-slate-500">{credentials.tokenFingerprint || "—"}</span></div>
            <div className="flex items-center justify-between"><span className="text-[11px] text-slate-500">Configured at</span><span className="text-[11px] text-slate-700">{formatDate(credentials.configuredAt, true)}</span></div>
            <div className="flex items-center justify-between"><span className="text-[11px] text-slate-500">Last successful sync</span><span className="text-[11px] text-slate-700">{formatDate(data?.lastSuccessfulSync, true)}</span></div>
            {connection.message && <p className={`rounded-lg px-3 py-2 text-[10px] ${connection.connected ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{connection.message}</p>}
          </div>
        </Card>

        <Card title="Required Meta permissions" icon={ShieldCheck}>
          <div className="space-y-2 p-4">
            {(data?.requiredPermissions || []).map((p) => {
              const ok = granted.has(p.toLowerCase());
              return (
                <div key={p} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
                  <span className="font-mono text-[10px] text-slate-600">{p}</span>
                  <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${ok ? "text-emerald-600" : "text-amber-600"}`}>{ok ? <Check size={12} /> : <X size={12} />}{ok ? "Granted" : "Not granted"}</span>
                </div>
              );
            })}
            <p className="pt-1 text-[10px] leading-4 text-slate-400">Permissions are reported by Meta&apos;s <code>/me/permissions</code> endpoint. Only real grants are shown.</p>
          </div>
        </Card>

        <Card title="Accessible ad accounts" icon={ExternalLink} action={<span className="text-[10px] text-slate-400">{data?.accessibleAccounts?.length || 0}</span>}>
          {data?.accessibleAccounts?.length ? (
            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {data.accessibleAccounts.map((a) => (
                <div key={a.metaAccountId} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0"><p className="truncate text-[11px] font-medium text-slate-700">{a.name}</p><p className="text-[9px] text-slate-400">{String(a.metaAccountId).replace(/^act_/, "")} · {a.currency}</p></div>
                  <StatusPill status={a.status} />
                </div>
              ))}
            </div>
          ) : <EmptyState compact title="No reachable accounts" message={connection.connected ? "This token cannot reach any ad accounts." : "Configure Meta in Meta API Settings to list accounts."} />}
        </Card>
      </div>

      {!credentials.configured && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-[11px] leading-5 text-amber-800">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>
            No access token is configured. Add it once in{" "}
            <Link href="/admin/meta-api" className="font-semibold underline">Meta API Settings</Link>; every Advertising page will then use it automatically.
          </span>
        </div>
      )}
    </div>
  );
}
