"use client";

import { useEffect, useState, useCallback } from "react";
import Swal from "sweetalert2";
import { BarChart3, TrendingUp, DollarSign, Users, Download, Calendar, FileText, RefreshCw, Target, Wallet } from "lucide-react";
import Pagination from "@/app/Component/Pagination";
import { adminFetch } from "@/lib/adminFetch";
import { formatDate } from "@/lib/dateFormat";
import { HighlightedName, HighlightedGroupNo } from "@/app/Component/UserIdentity";

const ITEMS_PER_PAGE = 20;

export default function ReportsPage() {
  const [activeTab, setActiveTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [financial, setFinancial] = useState({ rows: [], summary: null });
  const [userActivity, setUserActivity] = useState({ rows: [], total: 0 });
  const [adSpend, setAdSpend] = useState({ rows: [], summary: null });
  const [financialPeriod, setFinancialPeriod] = useState("daily");
  const [dateRange, setDateRange] = useState({ start: "", end: "" });
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState(1);
  const [usersTotalPages, setUsersTotalPages] = useState(1);
  const [adSpendTotalPages, setAdSpendTotalPages] = useState(1);

  useEffect(() => { setPage(1); }, [activeTab]);

  const getDefaultRange = () => {
    const end = new Date();
    const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { start: start.toISOString().split("T")[0], end: end.toISOString().split("T")[0] };
  };

  const loadOverview = useCallback(async () => {
    try { const res = await adminFetch("/api/admin/reports?type=overview"); const data = await res.json(); if (data.success) setOverview(data.data); } catch {}
  }, []);

  const loadFinancial = useCallback(async (period, start, end) => {
    try {
      let url = `/api/admin/reports?type=financial&period=${period}`;
      if (start) url += `&startDate=${start}`; if (end) url += `&endDate=${end}`;
      const res = await adminFetch(url); const data = await res.json(); if (data.success) setFinancial(data.data);
    } catch {}
  }, []);

  const loadUserActivity = useCallback(async (start, end, pageNum = 1) => {
    try {
      let url = `/api/admin/reports?type=users&page=${pageNum}&limit=${ITEMS_PER_PAGE}`; if (start) url += `&startDate=${start}`; if (end) url += `&endDate=${end}`;
      const res = await adminFetch(url); const data = await res.json();
      if (data.success) {
        setUserActivity({ rows: data.data.rows || [], total: data.data.total || 0 });
        setUsersTotalPages(data.data.totalPages || 1);
      }
    } catch {}
  }, []);

  const loadAdSpend = useCallback(async (start, end, pageNum = 1) => {
    try {
      let url = `/api/admin/reports?type=ad-spend&page=${pageNum}&limit=${ITEMS_PER_PAGE}`; if (start) url += `&startDate=${start}`; if (end) url += `&endDate=${end}`;
      const res = await adminFetch(url); const data = await res.json();
      if (data.success) {
        setAdSpend({ rows: data.data.rows || [], summary: data.data.summary || null });
        setAdSpendTotalPages(data.data.totalPages || 1);
      }
    } catch {}
  }, []);

  const currentRange = () => (dateRange.start && dateRange.end ? dateRange : getDefaultRange());

  // Mount: overview only (default tab). Other tabs load on demand so one
  // visit costs one request instead of four full-collection fan-outs.
  useEffect(() => {
    setLoading(true);
    loadOverview().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTabChange = (id) => {
    setActiveTab(id);
    setPage(1);
    const range = currentRange();
    setLoading(true);
    const job =
      id === "financial" ? loadFinancial(financialPeriod, range.start, range.end) :
      id === "users" ? loadUserActivity(range.start, range.end, 1) :
      id === "ad-spend" ? loadAdSpend(range.start, range.end, 1) :
      loadOverview();
    job.finally(() => setLoading(false));
  };

  // Period applies to the financial tab: reload it when visible.
  useEffect(() => {
    if (activeTab !== "financial") return;
    setLoading(true);
    const range = currentRange();
    loadFinancial(financialPeriod, range.start, range.end).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [financialPeriod]);

  const handleRefresh = () => {
    setLoading(true);
    const range = currentRange();
    const job =
      activeTab === "financial" ? loadFinancial(financialPeriod, range.start, range.end) :
      activeTab === "users" ? loadUserActivity(range.start, range.end, page) :
      activeTab === "ad-spend" ? loadAdSpend(range.start, range.end, page) :
      loadOverview();
    job.finally(() => setLoading(false));
  };

  const goToUsersPage = (p) => {
    setPage(p);
    const range = currentRange();
    setLoading(true);
    loadUserActivity(range.start, range.end, p).finally(() => setLoading(false));
  };

  const goToAdSpendPage = (p) => {
    setPage(p);
    const range = currentRange();
    setLoading(true);
    loadAdSpend(range.start, range.end, p).finally(() => setLoading(false));
  };

  const handleExport = async (type, format) => {
    setExporting(true);
    const range = dateRange.start && dateRange.end ? dateRange : getDefaultRange();
    try {
      let url = `/api/admin/reports/export?type=${type}&format=${format}&period=${financialPeriod}&startDate=${range.start}&endDate=${range.end}`;
      const res = await adminFetch(url);
      if (format === "csv") {
        const blob = await res.blob(); const link = document.createElement("a");
        link.href = URL.createObjectURL(blob); link.download = `${type}_report_${range.start}_to_${range.end}.csv`; link.click(); URL.revokeObjectURL(link.href);
        await Swal.fire({ icon: "success", title: "CSV downloaded", timer: 1000, showConfirmButton: false });
      } else if (format === "pdf") {
        const html = await res.text(); const win = window.open("", "_blank"); win.document.write(html); win.document.close(); win.focus(); win.print();
      }
    } catch (err) { await Swal.fire({ icon: "error", title: "Export failed", text: err.message });
    } finally { setExporting(false); }
  };

  const formatMoney = (val) => { const n = Number(val || 0); if (!Number.isFinite(n)) return "0.00"; return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };

  const tabs = [
    { id: "overview", label: "Overview", icon: BarChart3 },
    { id: "financial", label: "Financial", icon: DollarSign },
    { id: "users", label: "Users", icon: Users },
    { id: "ad-spend", label: "Ad Spend", icon: Target },
  ];

  const range = dateRange.start && dateRange.end ? dateRange : getDefaultRange();

  const financialTotalPages = Math.ceil(financial.rows.length / ITEMS_PER_PAGE);
  const paginatedFinancial = financial.rows.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  // Users / ad-spend rows arrive pre-paged from the server (20 per page).
  const paginatedUsers = userActivity.rows;
  const paginatedAdSpend = adSpend.rows;

  const StatCard = ({ label, value, sub, icon: Icon, color }) => (
    <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-medium text-slate-500">{label}</span>
        <span className={`p-2 ${color || "bg-slate-50 text-slate-600"} rounded-lg`}><Icon size={18} /></span>
      </div>
      <div className="text-2xl font-bold text-slate-900">{value}</div>
      {sub && <div className="text-xs text-slate-400 mt-1">{sub}</div>}
    </div>
  );

  if (loading && !overview) return <div className="text-slate-500 py-10 text-center">Loading reports...</div>;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Reports & Analytics</h1>
          <p className="text-sm text-slate-500 mt-0.5">Comprehensive business insights and exportable reports</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-sm">
            <Calendar size={14} className="text-slate-400" />
            <input type="date" value={dateRange.start || range.start} onChange={(e) => setDateRange((p) => ({ ...p, start: e.target.value }))} className="border-0 bg-transparent text-sm w-[130px]" />
            <span className="text-slate-300">&mdash;</span>
            <input type="date" value={dateRange.end || range.end} onChange={(e) => setDateRange((p) => ({ ...p, end: e.target.value }))} className="border-0 bg-transparent text-sm w-[130px]" />
          </div>
          <button onClick={handleRefresh} className="border border-slate-200 text-slate-700 rounded-lg px-3 py-2 text-sm font-medium hover:bg-slate-50 transition"><RefreshCw size={15} className={loading ? "animate-spin" : ""} /></button>
        </div>
      </div>

      <div className="flex gap-1 mb-6 bg-white rounded-xl border border-slate-200 p-1 shadow-sm overflow-x-auto">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (          <button key={t.id} onClick={() => handleTabChange(t.id)} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition ${activeTab === t.id ? "bg-[#E05305] text-white shadow" : "text-slate-600 hover:bg-slate-50"}`}><Icon size={16} /> {t.label}</button>);
        })}
      </div>

      {activeTab === "overview" && overview && (
        <div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <StatCard label="Total Users" value={overview.totalUsers} sub="Registered accounts" icon={Users} color="bg-blue-50 text-blue-600" />
            <StatCard label="Approved Deposits" value={`$${formatMoney(overview.approvedDepositsTotal)}`} sub={`${overview.approvedDepositsCount} transactions`} icon={TrendingUp} color="bg-emerald-50 text-emerald-600" />
            <StatCard label="Net Revenue" value={`$${formatMoney(overview.netRevenue)}`} sub="Total deposits" icon={DollarSign} color="bg-emerald-50 text-emerald-600" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Ad Accounts" value={overview.adAccounts} sub="Total managed" icon={Target} color="bg-sky-50 text-sky-600" />
            <StatCard label="Total Budget" value={`$${formatMoney(overview.totalBudget)}`} sub="Across all accounts" icon={DollarSign} color="bg-indigo-50 text-indigo-600" />
            <StatCard label="Total Spent" value={`$${formatMoney(overview.totalSpent)}`} sub={`${overview.totalBudget > 0 ? ((overview.totalSpent / overview.totalBudget) * 100).toFixed(1) : 0}% utilization`} icon={TrendingUp} color="bg-rose-50 text-rose-600" />
          </div>
        </div>
      )}

      {activeTab === "financial" && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-500">Period:</span>
              {["daily", "weekly", "monthly"].map((p) => (
                <button key={p} onClick={() => setFinancialPeriod(p)} className={`px-3 py-1.5 text-xs font-medium rounded-lg transition ${financialPeriod === p ? "bg-[#E05305] text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{p.charAt(0).toUpperCase() + p.slice(1)}</button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => handleExport("financial", "csv")} disabled={exporting} className="border border-slate-200 text-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-slate-50 transition flex items-center gap-1.5 disabled:opacity-50"><Download size={13} /> CSV</button>
              <button onClick={() => handleExport("financial", "pdf")} disabled={exporting} className="border border-slate-200 text-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-slate-50 transition flex items-center gap-1.5 disabled:opacity-50"><FileText size={13} /> PDF</button>
            </div>
          </div>
          {financial.summary && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4"><p className="text-xs text-emerald-600 font-medium">Total Deposits</p><p className="text-xl font-bold text-emerald-900">${formatMoney(financial.summary.totalDeposits)}</p></div>
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4"><p className="text-xs text-blue-600 font-medium">Net Revenue</p><p className="text-xl font-bold text-blue-900">${formatMoney(financial.summary.totalDeposits)}</p></div>
            </div>
          )}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead><tr className="bg-slate-50 text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200"><th className="py-3 px-4">Date</th><th className="py-3 px-4">Deposits</th><th className="py-3 px-4">Deposit Count</th></tr></thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {financial.rows.length > 0 ? paginatedFinancial.map((r, i) => (
                    <tr key={r.date || i} className="hover:bg-slate-50/40">
                      <td className="py-3 px-4 font-medium">{formatDate(r.date)}</td>
                      <td className="py-3 px-4 text-emerald-600 font-medium">${formatMoney(r.deposits)}</td>
                      <td className="py-3 px-4">{r.depositCount}</td>
                    </tr>
                  )) : <tr><td colSpan={3} className="py-8 text-center text-slate-400">No financial data in this period</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination page={page} totalPages={financialTotalPages} onPageChange={setPage} />
        </div>
      )}

      {activeTab === "users" && (
        <div>
          <div className="flex items-center justify-between gap-3 mb-4">
            <p className="text-sm text-slate-500">{userActivity.total} users in selected period</p>
            <div className="flex items-center gap-2">
              <button onClick={() => handleExport("users", "csv")} disabled={exporting} className="border border-slate-200 text-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-slate-50 transition flex items-center gap-1.5 disabled:opacity-50"><Download size={13} /> CSV</button>
              <button onClick={() => handleExport("users", "pdf")} disabled={exporting} className="border border-slate-200 text-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-slate-50 transition flex items-center gap-1.5 disabled:opacity-50"><FileText size={13} /> PDF</button>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead><tr className="bg-slate-50 text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200"><th className="py-3 px-4">User</th><th className="py-3 px-4">Balance</th><th className="py-3 px-4">Total Earned</th><th className="py-3 px-4">Deposits</th></tr></thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {userActivity.rows.length > 0 ? paginatedUsers.map((u, i) => (
                    <tr key={u.uid || i} className="hover:bg-slate-50/40">
                      <td className="py-3 px-4 max-w-[200px]"><HighlightedName name={u.displayName || u.email || u.uid?.slice(0, 16)} className="text-[13px] leading-5 max-w-full" /><p className="text-xs text-slate-400 truncate">{u.email}</p></td>
                      <td className="py-3 px-4 font-medium">${formatMoney(u.balance)}</td>
                      <td className="py-3 px-4">${formatMoney(u.totalEarned)}</td>
                      <td className="py-3 px-4"><span className="font-medium">{u.deposits}</span> <span className="text-xs text-slate-400 ml-1">($${formatMoney(u.depositTotal)})</span></td>
                    </tr>
                  )) : <tr><td colSpan={4} className="py-8 text-center text-slate-400">No user activity in this period</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination page={page} totalPages={Math.max(1, usersTotalPages)} onPageChange={goToUsersPage} />
        </div>
      )}

      {activeTab === "ad-spend" && (
        <div>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex flex-wrap items-center gap-4">
              {adSpend.summary && (<><span className="text-sm text-slate-500">{adSpend.summary.totalAccounts} accounts</span><span className="text-sm text-slate-500">Budget: <strong>${formatMoney(adSpend.summary.totalBudget)}</strong></span><span className="text-sm text-slate-500">Spent: <strong>${formatMoney(adSpend.summary.totalSpent)}</strong></span><span className="text-sm text-slate-500">Utilization: <strong className={adSpend.summary.utilization > 80 ? "text-red-600" : "text-emerald-600"}>{adSpend.summary.utilization.toFixed(1)}%</strong></span></>)}
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => handleExport("ad-spend", "csv")} disabled={exporting} className="border border-slate-200 text-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-slate-50 transition flex items-center gap-1.5 disabled:opacity-50"><Download size={13} /> CSV</button>
              <button onClick={() => handleExport("ad-spend", "pdf")} disabled={exporting} className="border border-slate-200 text-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-slate-50 transition flex items-center gap-1.5 disabled:opacity-50"><FileText size={13} /> PDF</button>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead><tr className="bg-slate-50 text-slate-400 text-xs font-bold uppercase tracking-wider border-b border-slate-200"><th className="py-3 px-4">Account</th><th className="py-3 px-4">Status</th><th className="py-3 px-4">Budget</th><th className="py-3 px-4">Spent</th><th className="py-3 px-4">Utilization</th><th className="py-3 px-4">User</th><th className="py-3 px-4">Last Sync</th></tr></thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {adSpend.rows.length > 0 ? paginatedAdSpend.map((a, i) => {
                    const budgetDollars = Number(a.spendCap || 0);
                    const util = budgetDollars > 0 ? (a.spent / budgetDollars) * 100 : 0;
                    return (<tr key={a._id || i} className="hover:bg-slate-50/40">
                      <td className="py-3 px-4 max-w-[200px]"><p className="font-medium text-slate-900 truncate">{a.name}</p><p className="text-xs font-mono text-blue-600 truncate">ID: {(a.metaAccountId || a.accountId || "").replace(/^act_/, "")}</p></td>
                      <td className="py-3 px-4"><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${a.status === "active" ? "bg-emerald-50 text-emerald-700" : a.status === "paused" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{a.status}</span></td>
                      <td className="py-3 px-4 font-medium">${formatMoney(budgetDollars)}</td>
                      <td className="py-3 px-4">${formatMoney(a.spent)}</td>
                      <td className="py-3 px-4"><div className="flex items-center gap-2"><div className="w-16 bg-slate-100 h-1.5 rounded-full overflow-hidden"><div className={`h-full rounded-full ${util > 90 ? "bg-red-500" : util > 70 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(util, 100)}%` }} /></div><span className={`text-xs font-medium ${util > 90 ? "text-red-600" : util > 70 ? "text-amber-600" : "text-emerald-600"}`}>{util.toFixed(1)}%</span></div></td>
                      <td className="py-3 px-4 text-xs text-slate-500 truncate max-w-[140px]">{a.email || "-"}</td>
                      <td className="py-3 px-4 text-xs text-slate-400">{a.lastSyncedAt ? formatDate(a.lastSyncedAt) : "-"}</td>
                    </tr>);
                  }) : <tr><td colSpan={7} className="py-8 text-center text-slate-400">No ad spend data in this period</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination page={page} totalPages={Math.max(1, adSpendTotalPages)} onPageChange={goToAdSpendPage} />
        </div>
      )}
    </div>
  );
}
