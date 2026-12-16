"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Swal from "sweetalert2";
import {
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Copy,
  GripVertical,
  Infinity as InfinityIcon,
  Lock,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from "lucide-react";

const PAGE_SIZE = 10;
const LOW_BALANCE_RATIO = 0.2;

// Exact order from the column customization reference.
const COLUMN_DEFS = [
  { key: "account", label: "Ad account", locked: true, defaultVisible: true, sortable: true },
  { key: "code", label: "Account code", defaultVisible: false, sortable: true },
  { key: "status", label: "Status", defaultVisible: true, sortable: true },
  { key: "health", label: "Health", defaultVisible: true, sortable: true },
  { key: "plan", label: "Plan", defaultVisible: false, sortable: false },
  { key: "spendLimit", label: "Spend limit", defaultVisible: false, sortable: true },
  { key: "lifetimeSpent", label: "Lifetime spent", defaultVisible: false, sortable: true },
  { key: "remaining", label: "Remaining", defaultVisible: true, sortable: true },
  { key: "spentCurrent", label: "Spent this month", defaultVisible: true, sortable: true },
  { key: "spentPrevious", label: "Spent last month", defaultVisible: false, sortable: true },
  { key: "budgetUsed", label: "Budget used", defaultVisible: true, sortable: true },
  { key: "lastTopUp", label: "Last top-up", defaultVisible: true, sortable: true },
  { key: "billing", label: "Billing", defaultVisible: false, sortable: false },
  { key: "actions", label: "Actions", locked: true, defaultVisible: true, sortable: false },
];

const DEFAULT_ORDER = COLUMN_DEFS.map((c) => c.key);
const DEFAULT_VISIBLE = Object.fromEntries(COLUMN_DEFS.map((c) => [c.key, c.defaultVisible]));
const COLUMN_BY_KEY = Object.fromEntries(COLUMN_DEFS.map((c) => [c.key, c]));

function formatMoney(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function timeAgo(date) {
  if (!date) return "—";
  const diffMs = Date.now() - new Date(date).getTime();
  if (!Number.isFinite(diffMs)) return "—";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function accountName(acc) {
  return acc?.displayName || acc?.metaAccountName || acc?.name || "Ad account";
}

function accountIdDigits(acc) {
  return String(acc?.metaAccountId || acc?.accountId || "").replace(/^act_/i, "").replace(/\D/g, "");
}

function statusLabel(acc) {
  const label = acc?.metaStatusLabel;
  if (label) return label;
  return acc?.status === "active" ? "Active" : acc?.status === "disabled" ? "Inactive" : "Inactive";
}

function isRunningLow(acc) {
  const cap = Number(acc?.metaSpendCap ?? acc?.spendCap ?? 0);
  const remaining = acc?.remainingBalance;
  return cap > 0 && remaining != null && Number(remaining) / cap <= LOW_BALANCE_RATIO;
}

function budgetInfo(acc) {
  const cap = Number(acc?.metaSpendCap ?? acc?.spendCap ?? 0);
  const spent = acc?.metaStatus != null ? Number(acc?.metaAmountSpent ?? 0) : Number(acc?.spent ?? 0);
  const pct = cap > 0 ? Math.max(0, Math.round((spent / cap) * 100)) : 0;
  return { cap, spent, pct };
}

function ColumnCustomizer({ order, visible, density, onToggle, onReorder, onDensity, onReset, onClose, monthLabels }) {
  const [dragKey, setDragKey] = useState(null);
  const [overKey, setOverKey] = useState(null);

  const handleDrop = (targetKey) => {
    if (dragKey && dragKey !== targetKey && !COLUMN_BY_KEY[targetKey]?.locked && !COLUMN_BY_KEY[dragKey]?.locked) {
      onReorder(dragKey, targetKey);
    }
    setDragKey(null);
    setOverKey(null);
  };

  return (
    <div className="absolute left-0 sm:left-auto sm:right-0 top-full z-40 mt-2 w-[264px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-xl">
      <div className="border-b border-slate-100 px-4 py-3">
        <p className="text-sm font-semibold text-slate-900">Columns · drag to reorder</p>
      </div>
      <div className="max-h-72 overflow-y-auto py-1.5">
        {order.map((key) => {
          const col = COLUMN_BY_KEY[key];
          if (!col) return null;
          return (
            <div
              key={key}
              draggable={!col.locked}
              onDragStart={(e) => { if (!col.locked) { setDragKey(key); e.dataTransfer.effectAllowed = "move"; } }}
              onDragOver={(e) => { if (!col.locked) { e.preventDefault(); setOverKey(key); } }}
              onDragEnd={() => { setDragKey(null); setOverKey(null); }}
              onDrop={(e) => { e.preventDefault(); handleDrop(key); }}
              className={`flex items-center gap-2 px-3 py-1.5 ${overKey === key ? "bg-orange-50" : ""} ${dragKey === key ? "opacity-50" : ""}`}
            >
              {col.locked ? (
                <span className="w-4 text-slate-400" aria-hidden="true"><Lock size={13} /></span>
              ) : (
                <span className="w-4 cursor-grab text-slate-400" aria-hidden="true"><GripVertical size={14} /></span>
              )}
              <input
                type="checkbox"
                checked={Boolean(visible[key])}
                disabled={col.locked}
                onChange={() => onToggle(key)}
                aria-label={`Show ${col.label} column`}
                className="h-4 w-4 shrink-0 accent-orange-500 disabled:opacity-50"
              />
              <span className={`flex-1 text-xs ${col.locked ? "text-slate-400" : "text-slate-700"}`}>
                {key === "spentCurrent" ? `Spent in ${monthLabels.current}` : key === "spentPrevious" ? `Spent in ${monthLabels.previous}` : col.label}
              </span>
              {col.locked && <Lock size={12} className="text-slate-400" aria-label="Locked column" />}
            </div>
          );
        })}
      </div>
      <div className="border-t border-slate-100 px-4 py-3">
        <p className="mb-2 text-sm font-semibold text-slate-900">Density</p>
        <div className="grid grid-cols-2 gap-2">
          {["comfortable", "compact"].map((mode) => (
            <button key={mode} type="button" onClick={() => onDensity(mode)}
              className={`rounded-lg border px-3 py-2 text-xs font-medium capitalize transition ${
                density === mode ? "border-orange-500 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}>
              {mode}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5">
        <button type="button" onClick={onReset} className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900">
          Reset to default
        </button>
        <button type="button" onClick={onClose} className="text-xs font-medium text-slate-500 hover:text-slate-800">Done</button>
      </div>
    </div>
  );
}

export default function AdAccountTable({
  accounts = [],
  loading = false,
  error = null,
  healthById = {},
  spendById = {},
  monthLabels = { current: "Dec", previous: "Nov" },
  onTopUp,
  onToggleMenu,
  openMenuId = null,
  onRefreshAll,
  refreshing = false,
  lastRefreshedAt = null,
}) {
  const [statusTab, setStatusTab] = useState("all");
  const [search, setSearch] = useState("");
  const [healthFilter, setHealthFilter] = useState("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [order, setOrder] = useState(DEFAULT_ORDER);
  const [visible, setVisible] = useState(DEFAULT_VISIBLE);
  const [density, setDensity] = useState("comfortable");
  const [sortKey, setSortKey] = useState("");
  const [sortDir, setSortDir] = useState("asc");
  const [page, setPage] = useState(1);
  const [now, setNow] = useState(() => Date.now());

  // Keep the "Refresh · 5m" indicator live. The update happens in the timer
  // callback, never synchronously inside the effect body.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const refreshMinutes = lastRefreshedAt ? Math.max(0, Math.floor((now - new Date(lastRefreshedAt).getTime()) / 60000)) : null;

  const toggleColumn = (key) => {
    if (COLUMN_BY_KEY[key]?.locked) return;
    setVisible((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const reorderColumn = (from, to) => {
    const unlocked = order.filter((k) => !COLUMN_BY_KEY[k]?.locked);
    const fromIndex = unlocked.indexOf(from);
    const toIndex = unlocked.indexOf(to);
    if (fromIndex < 0 || toIndex < 0) return;
    const next = [...unlocked];
    next.splice(toIndex, 0, next.splice(fromIndex, 1)[0]);
    setOrder([...order.filter((k) => COLUMN_BY_KEY[k]?.locked), ...next]);
  };

  const resetColumns = () => {
    setOrder(DEFAULT_ORDER);
    setVisible(DEFAULT_VISIBLE);
    setDensity("comfortable");
  };

  const requestSort = (key) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
    setPage(1);
  };

  const healthOf = (acc) => acc?.health || healthById[accountIdDigits(acc)] || null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = accounts.filter((acc) => {
      if (statusTab === "active" && acc?.status !== "active") return false;
      if (statusTab === "low" && !isRunningLow(acc)) return false;
      const health = acc?.health || healthById[accountIdDigits(acc)] || null;
      if (healthFilter === "healthy" && health !== "healthy") return false;
      if (healthFilter === "attention" && !(health === "at-risk" || health === "warning")) return false;
      if (q && ![accountName(acc), acc?.accountId, acc?.metaAccountId].some((v) => String(v || "").toLowerCase().includes(q))) return false;
      return true;
    });

    if (!sortKey) return rows;
    const value = (acc) => {
      switch (sortKey) {
        case "account": return accountName(acc).toLowerCase();
        case "code": return String(acc?.accountId || "").toLowerCase();
        case "status": return statusLabel(acc).toLowerCase();
        case "health": return { healthy: 3, warning: 2, "at-risk": 1 }[acc?.health || healthById[accountIdDigits(acc)]] ?? 0;
        case "spendLimit": return Number(acc?.metaSpendCap ?? acc?.spendCap ?? 0);
        case "lifetimeSpent": return Number(acc?.metaAmountSpent ?? acc?.spent ?? 0);
        case "remaining": return acc?.remainingBalance == null ? -Infinity : Number(acc.remainingBalance);
        case "spentCurrent": return Number(spendById[accountIdDigits(acc)]?.current ?? 0);
        case "spentPrevious": return Number(spendById[accountIdDigits(acc)]?.previous ?? 0);
        case "budgetUsed": return budgetInfo(acc).pct;
        case "lastTopUp": return acc?.lastTopUp?.date ? new Date(acc.lastTopUp.date).getTime() : 0;
        default: return 0;
      }
    };
    return [...rows].sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      const result = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
      return sortDir === "asc" ? result : -result;
    });
  }, [accounts, statusTab, search, healthFilter, sortKey, sortDir, healthById, spendById]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const shownColumns = order.filter((key) => visible[key]);

  const copyId = async (acc) => {
    const id = accountIdDigits(acc);
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Account ID copied", timer: 1400, showConfirmButton: false });
    } catch {
      Swal.fire({ toast: true, position: "top-end", icon: "error", title: "Could not copy ID", timer: 1400, showConfirmButton: false });
    }
  };

  const cellPadding = density === "compact" ? "py-2" : "py-3.5";
  const cellClass = `px-3 ${cellPadding} align-middle`;
  const headerClass = "px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap";

  const renderCell = (key, acc) => {
    const health = healthOf(acc);
    const spend = spendById[accountIdDigits(acc)] || {};
    const budget = budgetInfo(acc);
    const id = accountIdDigits(acc);

    switch (key) {
      case "account":
        return (
          <div className="flex min-w-0 items-center gap-2">
            <InfinityIcon size={17} className="shrink-0 text-sky-500" aria-label="Meta" />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-slate-800" title={accountName(acc)}>{accountName(acc)}</p>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="font-mono text-[11px] text-slate-400">{id || "—"}</span>
                {id && (
                  <button type="button" onClick={() => copyId(acc)} aria-label={`Copy account ID ${id}`}
                    className="text-slate-400 transition hover:text-orange-600">
                    <Copy size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      case "code":
        return <span className="font-mono text-[12px] text-slate-700">{acc?.accountId || "—"}</span>;
      case "status":
        return (
          <div>
            <span className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${acc?.status === "active" ? "text-slate-800" : "text-slate-500"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${acc?.status === "active" ? "bg-emerald-500" : "bg-slate-400"}`} />
              {statusLabel(acc)}
            </span>
            <p className="mt-0.5 text-[11px] text-slate-400">Updated {timeAgo(acc?.lastSyncedAt)}</p>
          </div>
        );
      case "health":
        if (health === "healthy") return <span className="text-[13px] font-medium text-slate-700">Healthy</span>;
        if (health === "at-risk" || health === "warning") return <span className="text-[13px] font-medium text-amber-600">Needs attention</span>;
        return <span className="text-[13px] text-slate-400">—</span>;
      case "plan":
        return <span className="text-[13px] text-slate-400" title="Plan data is not provided by the connected Meta API">—</span>;
      case "spendLimit":
        return <span className="text-[13px] text-slate-700">${formatMoney(budget.cap)}</span>;
      case "lifetimeSpent":
        return <span className="text-[13px] text-slate-700">${formatMoney(acc?.metaStatus != null ? acc?.metaAmountSpent : acc?.spent)}</span>;
      case "remaining":
        return <span className="text-[13px] font-medium text-slate-800">
          {acc?.remainingBalance == null ? "—" : `$${formatMoney(acc.remainingBalance)}`}
        </span>;
      case "spentCurrent":
        return <span className="text-[13px] text-slate-700">{spend.current == null ? "—" : `$${formatMoney(spend.current)}`}</span>;
      case "spentPrevious":
        return <span className="text-[13px] text-slate-700">{spend.previous == null ? "—" : `$${formatMoney(spend.previous)}`}</span>;
      case "budgetUsed":
        return (
          <div className="min-w-[130px]">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${budget.pct > 100 ? "bg-red-500" : budget.pct > 70 ? "bg-amber-500" : "bg-emerald-600"}`}
                style={{ width: `${Math.min(budget.pct, 100)}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">{budget.pct}% of ${formatMoney(budget.cap)} planned</p>
          </div>
        );
      case "lastTopUp":
        return acc?.lastTopUp?.date ? (
          <div>
            <p className="text-[13px] text-slate-700">{new Date(acc.lastTopUp.date).toLocaleDateString()}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">{timeAgo(acc.lastTopUp.date)}</p>
          </div>
        ) : <span className="text-[13px] text-slate-400">—</span>;
      case "billing": {
        const due = acc?.metaBalance;
        const prepaid = acc?.prepaidBalanceStatus === "available" ? acc?.prepaidBalance : null;
        if (due == null && prepaid == null) return <span className="text-[13px] text-slate-400">—</span>;
        return (
          <div>
            {due != null && <p className="text-[12px] text-slate-700">Due ${formatMoney(due)}</p>}
            {prepaid != null && <p className="mt-0.5 text-[11px] text-emerald-600">Funds ${formatMoney(prepaid)}</p>}
          </div>
        );
      }
      case "actions":
        return (
          <div className="flex items-center justify-end gap-1.5">
            <button type="button" onClick={() => onTopUp?.(acc)}
              className="whitespace-nowrap rounded-lg bg-[#EA580C] px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-[#C2410C]">
              Top up
            </button>
            <button type="button" aria-label={`Actions for ${accountName(acc)}`} aria-haspopup="menu"
              aria-expanded={openMenuId === acc?._id} onClick={(e) => onToggleMenu?.(e, acc)}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
              <MoreVertical size={16} />
            </button>
          </div>
        );
      default:
        return null;
    }
  };

  const startIdx = (safePage - 1) * PAGE_SIZE;

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-3.5 py-3 sm:px-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex w-full sm:w-max items-center rounded-lg border border-slate-200 bg-white p-0.5">
          {[
            { key: "all", label: "All" },
            { key: "active", label: "Active" },
            { key: "low", label: "Running low" },
          ].map((tab) => (
            <button key={tab.key} type="button" onClick={() => { setStatusTab(tab.key); setPage(1); }}
              className={`flex-1 sm:flex-initial rounded-md px-3 sm:px-3.5 py-1.5 text-xs font-semibold transition text-center ${
                statusTab === tab.key ? "bg-[#EA580C] text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"
              }`}>
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:min-w-[190px] sm:flex-1 sm:max-w-xs">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search name or ID"
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 outline-none placeholder:text-slate-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15" />
          </div>

          <div className="relative">
            <button type="button" onClick={() => { setFilterOpen((v) => !v); setColumnsOpen(false); }}
              aria-label="Filters" aria-expanded={filterOpen}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
                healthFilter !== "all" ? "border-orange-300 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}>
              <SlidersHorizontal size={15} /> <span className="hidden sm:inline">Filters</span>
            </button>
            {filterOpen && (
              <div className="absolute left-0 sm:left-auto sm:right-0 top-full z-40 mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
                <p className="mb-3 text-sm font-semibold text-slate-900">Filters</p>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">Health</label>
                <select value={healthFilter} onChange={(e) => { setHealthFilter(e.target.value); setPage(1); }}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none focus:border-orange-500">
                  <option value="all">All health states</option>
                  <option value="healthy">Healthy</option>
                  <option value="attention">Needs attention</option>
                </select>
                <button type="button" onClick={() => { setHealthFilter("all"); setPage(1); }}
                  className="mt-3 text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900">
                  Reset filters
                </button>
              </div>
            )}
          </div>

          <div className="relative">
            <button type="button" onClick={() => { setColumnsOpen((v) => !v); setFilterOpen(false); }}
              aria-label="Customize columns" aria-expanded={columnsOpen}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50">
              <Columns3 size={15} /> <span className="hidden sm:inline">Columns</span> <ChevronDown size={12} />
            </button>
            {columnsOpen && (
              <ColumnCustomizer
                order={order}
                visible={visible}
                density={density}
                onToggle={toggleColumn}
                onReorder={reorderColumn}
                onDensity={setDensity}
                onReset={resetColumns}
                onClose={() => setColumnsOpen(false)}
                monthLabels={monthLabels}
              />
            )}
          </div>

          <button type="button" onClick={onRefreshAll} disabled={refreshing}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-60">
            <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
            <span className="hidden xs:inline sm:inline">Refresh{refreshMinutes != null ? ` · ${refreshMinutes}m` : ""}</span>
          </button>

          <Link href="/user-dashboard/ad-account-request"
            className="ml-auto sm:ml-0 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#EA580C] px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-[#C2410C]">
            <Plus size={15} /> <span>Request ad account</span>
          </Link>
        </div>
      </div>

      {/* Mobile Compact Card View (< md) */}
      <div className="md:hidden divide-y divide-slate-100">
        {loading ? (
          <div className="px-4 py-10 text-center text-xs text-slate-400">Loading ad accounts...</div>
        ) : error ? (
          <div className="px-4 py-10 text-center text-xs text-red-600">{error}</div>
        ) : pageRows.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-slate-400">No ad accounts found</div>
        ) : (
          pageRows.map((acc) => {
            const health = healthOf(acc);
            const spend = spendById[accountIdDigits(acc)] || {};
            const budget = budgetInfo(acc);
            const id = accountIdDigits(acc);
            return (
              <div key={acc._id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <InfinityIcon size={16} className="mt-0.5 shrink-0 text-sky-500" aria-label="Meta" />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-slate-900">{accountName(acc)}</p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-slate-400">{id || "—"}</span>
                        {id && (
                          <button type="button" onClick={() => copyId(acc)} aria-label={`Copy account ID ${id}`}
                            className="text-slate-400 transition hover:text-orange-600">
                            <Copy size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => onTopUp?.(acc)}
                      className="rounded-lg bg-[#EA580C] px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#C2410C]">
                      Top up
                    </button>
                    <button type="button" aria-label={`Actions for ${accountName(acc)}`} aria-haspopup="menu"
                      aria-expanded={openMenuId === acc?._id} onClick={(e) => onToggleMenu?.(e, acc)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                      <MoreVertical size={16} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Remaining</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {acc?.remainingBalance == null ? "—" : `$${formatMoney(acc.remainingBalance)}`}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Spent ({monthLabels.current})</span>
                    <span className="font-medium text-slate-700 tabular-nums">
                      {spend.current == null ? "—" : `$${formatMoney(spend.current)}`}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Status</span>
                    <span className={`inline-flex items-center gap-1 font-medium ${acc?.status === "active" ? "text-emerald-700" : "text-slate-500"}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${acc?.status === "active" ? "bg-emerald-500" : "bg-slate-400"}`} />
                      {statusLabel(acc)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${budget.pct > 100 ? "bg-red-500" : budget.pct > 70 ? "bg-amber-500" : "bg-emerald-600"}`}
                        style={{ width: `${Math.min(budget.pct, 100)}%` }} />
                    </div>
                    <p className="mt-1 text-[10px] text-slate-500 tabular-nums">{budget.pct}% of ${formatMoney(budget.cap)} cap</p>
                  </div>
                  {health ? (
                    <span className={`shrink-0 text-[11px] font-medium ${health === "healthy" ? "text-emerald-700" : "text-amber-600"}`}>
                      {health === "healthy" ? "Healthy" : "Needs attention"}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Tablet & Desktop Table View (md+) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/60">
              {shownColumns.map((key) => {
                const col = COLUMN_BY_KEY[key];
                return (
                  <th key={key} className={`${headerClass} ${key === "actions" ? "text-right" : ""}`}>
                    {col?.sortable ? (
                      <button type="button" onClick={() => requestSort(key)}
                        className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-slate-800">
                        {key === "spentCurrent" ? `Spent in ${monthLabels.current}` : key === "spentPrevious" ? `Spent in ${monthLabels.previous}` : col.label}
                        <ArrowUpDown size={11} className={sortKey === key ? "text-orange-600" : "text-slate-300"} />
                      </button>
                    ) : (
                      <span>{col?.label}</span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={Math.max(1, shownColumns.length)} className="px-3 py-10 text-center text-xs text-slate-400">Loading ad accounts...</td></tr>
            ) : error ? (
              <tr><td colSpan={Math.max(1, shownColumns.length)} className="px-3 py-10 text-center text-xs text-red-600">{error}</td></tr>
            ) : pageRows.length === 0 ? (
              <tr><td colSpan={Math.max(1, shownColumns.length)} className="px-3 py-12 text-center text-sm text-slate-400">No ad accounts found</td></tr>
            ) : pageRows.map((acc) => (
              <tr key={acc._id} className="transition-colors hover:bg-slate-50/60">
                {shownColumns.map((key) => (
                  <td key={key} className={`${cellClass} ${key === "actions" ? "text-right" : ""}`}>{renderCell(key, acc)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!loading && !error && filtered.length > 0 && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-b-xl flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500 tabular-nums">
            Showing {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, filtered.length)} of {filtered.length} accounts
          </p>
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page of ad accounts"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <ChevronLeft size={14} />
                <span className="hidden sm:inline">Prev</span>
              </button>
              <span className="px-2 text-xs font-semibold text-slate-700 tabular-nums">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page of ad accounts"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
