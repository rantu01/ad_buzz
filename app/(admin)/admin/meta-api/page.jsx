"use client";

import { useEffect, useState, useCallback } from "react";
import Swal from "sweetalert2";
import { RefreshCw, CheckCircle, XCircle, Clock, Database, AlertTriangle, Settings } from "lucide-react";
import Pagination from "@/app/Component/Pagination";
import { formatDateTime } from "@/lib/dateFormat";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { authFetch } from "@/lib/authFetch";

const ITEMS_PER_PAGE = 20;

export default function MetaApiSettingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [connectionTest, setConnectionTest] = useState(null);
  const [metaAccounts, setMetaAccounts] = useState([]);
  const [syncLogs, setSyncLogs] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState("settings");
  const [page, setPage] = useState(1);

  useEffect(() => { setPage(1); }, [activeTab]);

  const accountsTotalPages = Math.ceil(metaAccounts.length / ITEMS_PER_PAGE);
  const paginatedMetaAccounts = metaAccounts.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  const logsTotalPages = Math.ceil(syncLogs.length / ITEMS_PER_PAGE);
  const paginatedSyncLogs = syncLogs.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const loadSettings = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const res = await authFetch("/api/admin/meta-api", {}, user);
      const data = await res.json();
      if (data.success) setSettings(data.settings);
    } finally {
      setLoading(false);
    }
  }, [user]);

  const loadMetaAccounts = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const res = await authFetch("/api/admin/meta-api/sync?type=meta-accounts", {}, user);
      const data = await res.json();
      if (data.success) setMetaAccounts(data.accounts || []);
    } catch {}
  }, [user]);

  const loadSyncLogs = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const res = await authFetch("/api/admin/meta-api/sync?type=logs", {}, user);
      const data = await res.json();
      if (data.success) setSyncLogs(data.logs || []);
    } catch {}
  }, [user]);

  useEffect(() => {
    if (authLoading || !user?.uid) return;
    loadSettings();
    loadMetaAccounts();
    loadSyncLogs();
  }, [authLoading, user?.uid, loadSettings, loadMetaAccounts, loadSyncLogs]);

  useEffect(() => {
    if (!user?.uid) return;
    // Slow fallback refresh only; realtime changes arrive via SSE granular
    // events on the ad-account pages. A single shared backend reconcile
    // feeds all clients, so this page must not poll the full list aggressively.
    const id = setInterval(loadMetaAccounts, 300000);
    return () => clearInterval(id);
  }, [user?.uid, loadMetaAccounts]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    const form = e.target;
    const payload = {
      businessManagerId: form.bmId.value.trim(),
      appId: form.appId.value.trim(),
      accessToken: form.accessToken.value.trim(),
      appSecret: form.appSecret?.value?.trim() || undefined,
      autoSyncEnabled: form.autoSync.checked,
    };

    try {
      const res = await authFetch("/api/admin/meta-api", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }, user);
      const data = await res.json();
      if (data.success) {
        setConnectionTest(data.connectionTest || null);
        await Swal.fire({ icon: "success", title: "Settings saved", timer: 1000, showConfirmButton: false });
        loadSettings();
        if (data.connectionTest?.success) loadMetaAccounts();
      } else {
        await Swal.fire({ icon: "error", title: "Failed", text: data.message });
      }
    } catch (err) {
      await Swal.fire({ icon: "error", title: "Error", text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleFetchAccounts = async (silent = false) => {
    setSyncing(true);
    try {
      const res = await authFetch("/api/admin/meta-api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "fetch-accounts" }),
      }, user);
      const data = await res.json();
      if (data.success) {
        if (!silent) {
          await Swal.fire({
            icon: "success",
            title: data.queued ? "Meta account sync queued" : `Fetched ${data.count} accounts`,
            text: data.queued ? `Showing the ${data.count} most recently synchronized accounts while the refresh runs.` : undefined,
            timer: data.queued ? 2200 : 1500,
            showConfirmButton: false,
          });
        }
        loadMetaAccounts();
        loadSyncLogs();
      } else {
        if (!silent) {
          await Swal.fire({ icon: "error", title: "Failed", text: data.message });
        }
      }
    } catch (err) {
      if (!silent) {
        await Swal.fire({ icon: "error", title: "Error", text: err.message });
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncSpend = async () => {
    setSyncing(true);
    try {
      const res = await authFetch("/api/admin/meta-api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync-spend" }),
      }, user);
      const data = await res.json();
      if (data.success) {
        await Swal.fire({
          icon: data.errors > 0 ? "warning" : "success",
          title: data.queued ? "Spend sync queued" : `Sync done: ${data.synced} synced, ${data.errors} errors`,
          timer: 2000,
          showConfirmButton: false,
        });
        loadSyncLogs();
      } else {
        await Swal.fire({ icon: "error", title: "Sync failed", text: data.message });
      }
    } catch (err) {
      await Swal.fire({ icon: "error", title: "Error", text: err.message });
    } finally {
      setSyncing(false);
    }
  };

  const handleTestConnection = async () => {
    setSyncing(true);
    try {
      const res = await authFetch("/api/admin/meta-api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test-connection" }),
      }, user);
      const data = await res.json();
      setConnectionTest(data.connectionTest || { success: false, message: data.message });
    } catch (err) {
      setConnectionTest({ success: false, message: err.message });
    } finally {
      setSyncing(false);
    }
  };

  const formatTime = (d) => d ? formatDateTime(d) : "\u2014";

  if (authLoading || (loading && user?.uid)) return <p className="text-slate-500">Loading Meta API Settings...</p>;

  const tabs = [
    { id: "settings", label: "Settings", icon: Settings },
    { id: "accounts", label: `Meta Accounts (${metaAccounts.length})`, icon: Database },
    { id: "logs", label: `Sync Logs (${syncLogs.length})`, icon: Clock },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Meta API Settings</h1>
          <p className="text-sm text-slate-500 mt-0.5">Configure Meta (Facebook) Marketing API integration</p>
        </div>
      </div>

      <div className="flex gap-1 mb-6 bg-white rounded-xl border border-slate-200 p-1 shadow-sm">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition ${activeTab === t.id ? "bg-[#E05305] text-white shadow" : "text-slate-600 hover:bg-slate-50"}`}>
              <Icon size={16} /> {t.label}
            </button>
          );
        })}
      </div>

      {activeTab === "settings" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <form onSubmit={handleSave} className="space-y-5 max-w-2xl">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Business Manager ID</label>
              <input name="bmId" defaultValue={settings?.businessManagerId || ""} placeholder="123456789012345" className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">App ID</label>
              <input name="appId" defaultValue={settings?.appId || ""} placeholder="123456789012345" className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Access Token {settings?.hasAccessToken && <span className="ml-2 inline-flex items-center gap-1 text-xs text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full"><CheckCircle size={12} /> Configured</span>}</label>
              <textarea name="accessToken" rows={3} placeholder="EAAx..." className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white font-mono" defaultValue="" />
              <p className="text-xs text-slate-400 mt-1">Leave blank to keep the existing token.</p>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">App Secret {settings?.hasAppSecret && <span className="ml-2 inline-flex items-center gap-1 text-xs text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full"><CheckCircle size={12} /> Configured</span>}</label>
              <input name="appSecret" type="password" placeholder="Meta App Secret (for webhook signature verification)" className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white font-mono" defaultValue="" autoComplete="new-password" />
              <p className="text-xs text-slate-400 mt-1">Required to verify Meta webhook signatures at <span className="font-mono">/api/meta/webhook</span>. Leave blank to keep the existing secret.</p>
            </div>
            <div className="flex items-center gap-3">
              <button type="button" onClick={handleTestConnection} disabled={syncing} className="border border-slate-200 text-slate-700 rounded-lg px-4 py-2.5 text-sm font-medium hover:bg-slate-50 transition disabled:opacity-50">
                {syncing ? "Testing..." : "Test Connection"}
              </button>
            </div>
            {connectionTest && (
              <div className={`rounded-lg p-4 text-sm ${connectionTest.success ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-red-50 text-red-800 border border-red-200"}`}>
                <div className="flex items-center gap-2 font-medium mb-1">
                  {connectionTest.success ? <CheckCircle size={16} /> : <XCircle size={16} />}
                  {connectionTest.success ? "Connection Successful" : "Connection Failed"}
                </div>
                <p className="text-xs opacity-80">{connectionTest.message}</p>
              </div>
            )}
            <hr className="border-slate-200" />
            <div className="space-y-3">
              <label className="flex items-center gap-3">
                <input type="checkbox" name="autoSync" defaultChecked={settings?.autoSyncEnabled || false} className="w-4 h-4 rounded border-slate-300 text-[#E05305]" />
                <div><span className="text-sm font-medium text-slate-700">Auto Sync</span><p className="text-xs text-slate-400">Enable automatic periodic sync (requires cron job)</p></div>
              </label>
            </div>
            <button type="submit" disabled={saving} className="bg-[#E05305] text-white rounded-lg px-6 py-2.5 text-sm font-medium hover:bg-[#c84a04] transition disabled:opacity-50">
              {saving ? "Saving..." : "Save Settings"}
            </button>
          </form>
        </div>
      )}

      {activeTab === "accounts" && (
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <button onClick={handleFetchAccounts} disabled={syncing} className="bg-[#E05305] text-white rounded-lg px-4 py-2.5 text-sm font-medium hover:bg-[#c84a04] transition disabled:opacity-50 flex items-center gap-2">
              <RefreshCw size={16} className={syncing ? "animate-spin" : ""} /> {syncing ? "Fetching..." : "Fetch from Meta BM"}
            </button>
            <button onClick={handleSyncSpend} disabled={syncing} className="border border-slate-200 text-slate-700 rounded-lg px-4 py-2.5 text-sm font-medium hover:bg-slate-50 transition disabled:opacity-50 flex items-center gap-2">
              <RefreshCw size={16} className={syncing ? "animate-spin" : ""} /> {syncing ? "Syncing..." : "Sync Spend Data"}
            </button>
            <span className="text-xs text-slate-400">{metaAccounts.length} accounts from Meta</span>
          </div>
          {metaAccounts.length > 0 ? (
            <>
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                      <th className="py-3 px-4">Account Name</th>
                      <th className="py-3 px-4">Meta Account ID</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Currency</th>
                      <th className="py-3 px-4">Balance</th>
                      <th className="py-3 px-4">Spend Cap</th>
                      <th className="py-3 px-4">Amount Spent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {paginatedMetaAccounts.map((acc, i) => (
                      <tr key={acc.metaAccountId || i} className="hover:bg-slate-50/40">
                        <td className="py-3 px-4 font-medium max-w-[200px] truncate">{acc.name}</td>
                        <td className="py-3 px-4 font-mono text-xs text-blue-600">ID: {(acc.metaAccountId || "").replace(/^act_/, "")}</td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${acc.accountStatus === 1 ? "bg-emerald-50 text-emerald-700" : acc.accountStatus === 2 ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"}`}>
                            {acc.accountStatus === 1 ? "Active" : acc.accountStatus === 2 ? "Disabled" : `Status ${acc.accountStatus}`}
                          </span>
                        </td>
                        <td className="py-3 px-4">{acc.currency}</td>
                        <td className="py-3 px-4">${Number(acc.balance).toLocaleString()}</td>
                        <td className="py-3 px-4">${Number(acc.spendCap).toLocaleString()}</td>
                        <td className="py-3 px-4">${Number(acc.amountSpent).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
              </table>
            </div>
          </div>
          <Pagination page={page} totalPages={accountsTotalPages} onPageChange={setPage} />
          </>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-10 text-center">
            <Database size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500">No Meta accounts fetched yet</p>
          </div>
        )}
      </div>
      )}

      {activeTab === "logs" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {syncLogs.length > 0 ? (
            <>
            <div className="divide-y divide-slate-100">
              {paginatedSyncLogs.map((log, i) => (
                <div key={log._id || i} className="p-4 hover:bg-slate-50/40">
                  <div className="flex items-center gap-2 mb-1">
                    {log.type === "success" ? <CheckCircle size={14} className="text-emerald-500" /> : log.type === "warning" ? <AlertTriangle size={14} className="text-amber-500" /> : log.type === "error" ? <XCircle size={14} className="text-red-500" /> : <Clock size={14} className="text-blue-500" />}
                    <span className="text-xs text-slate-400">{formatTime(log.createdAt)}</span>
                  </div>
                  <p className="text-sm text-slate-700 ml-6">{log.message}</p>
                </div>
              ))}
            </div>
            <Pagination page={page} totalPages={logsTotalPages} onPageChange={setPage} />
            </>
          ) : (
            <div className="p-10 text-center"><Clock size={40} className="mx-auto text-slate-300 mb-3" /><p className="text-slate-500">No sync logs yet</p></div>
          )}
        </div>
      )}
    </div>
  );
}
