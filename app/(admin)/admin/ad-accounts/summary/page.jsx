"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUpCircle,
  Clock,
  DollarSign,
  Layers,
  Megaphone,
  RefreshCw,
  Search,
  Users,
  Wallet,
  X,
  CreditCard,
  Filter,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  TrendingDown,
  Minus,
  Plus,
  Target,
  Banknote,
  PiggyBank,
  Activity,
  Award,
} from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { authFetch } from "@/lib/authFetch";
import Pagination from "@/app/Component/Pagination";
import { formatDate, formatDateTime } from "@/lib/dateFormat";

const ITEMS_PER_PAGE = 20;
const EMPTY_ARRAY = [];

function formatMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatMoneyOrNA(val) {
  if (val === null || val === undefined || val === "") return "N/A";
  const n = Number(val);
  if (!Number.isFinite(n)) return "N/A";
  return `$${formatMoney(n)}`;
}

function formatMoneyCompact(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "$0.00";
  if (n >= 1000000) return `$${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `$${(n / 1000).toFixed(1)}K`;
  return `$${formatMoney(n)}`;
}

function statusKeyOf(acc) {
  if (acc.metaStatus === 1) return "active";
  if (acc.metaStatus === 2) return "disabled";
  if (acc.metaStatus === 3) return "inactive";
  if (acc.metaStatus != null) return "other";
  const local = String(acc.status || "").toLowerCase();
  if (local === "active") return "active";
  if (local === "disabled") return "disabled";
  if (local === "paused" || local === "inactive") return "inactive";
  return "unknown";
}

function statusLabelOf(acc) {
  if (acc.metaStatusLabel) return acc.metaStatusLabel;
  return (
    {
      active: "Active",
      disabled: "Disabled",
      inactive: "Inactive",
      unknown: "No Meta data",
      other: "Other",
    }[statusKeyOf(acc)] || "Unknown"
  );
}

function StatusBadge({ account }) {
  const key = statusKeyOf(account);
  const cls =
    key === "active"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : key === "disabled"
      ? "bg-red-50 text-red-700 border-red-200"
      : key === "inactive"
        ? "bg-slate-100 text-slate-600 border-slate-200"
        : "bg-amber-50 text-amber-700 border-amber-200";
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cls}`}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-75" />
      <span className="truncate">{statusLabelOf(account)}</span>
    </span>
  );
}

function KpiCard({ label, value, sub, trend, trendLabel, icon: Icon, iconBg, iconColor }) {
  return (
    <article className="group flex h-full min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-sm 2xl:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 leading-snug">
          {label}
        </p>
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg 2xl:h-10 2xl:w-10"
          style={{ backgroundColor: `${iconBg}1A`, color: iconColor }}
        >
          <Icon size={18} />
        </div>
      </div>
      <div className="mt-2.5 min-w-0">
        <p className="break-words font-mono text-xl font-bold tracking-tight text-slate-900 tabular-nums 2xl:text-2xl">
          {value}
        </p>
        {sub ? <p className="mt-1 break-words text-xs leading-relaxed text-slate-400">{sub}</p> : null}
        {trend !== undefined && trend !== null && (
          <p className="mt-2 flex flex-wrap items-center gap-1 font-mono text-xs font-medium tabular-nums">
            {trend >= 0 ? (
              <>
                <TrendingUp size={12} className="shrink-0 text-emerald-600" />
                <span className="text-emerald-600">+{trend.toFixed(1)}%</span>
              </>
            ) : (
              <>
                <TrendingDown size={12} className="shrink-0 text-red-600" />
                <span className="text-red-600">{trend.toFixed(1)}%</span>
              </>
            )}
            {trendLabel && <span className="text-slate-400">{trendLabel}</span>}
          </p>
        )}
      </div>
    </article>
  );
}

function PageSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading ad accounts summary">
      <div className="animate-pulse space-y-2">
        <div className="h-3 w-28 rounded bg-slate-200" />
        <div className="h-7 w-64 rounded bg-slate-200" />
        <div className="h-4 w-96 max-w-full rounded bg-slate-200" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="animate-pulse rounded-xl border border-slate-200 bg-white p-4 2xl:p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="h-3 w-24 rounded bg-slate-200" />
              <div className="h-9 w-9 shrink-0 rounded-lg bg-slate-100 2xl:h-10 2xl:w-10" />
            </div>
            <div className="mt-3 h-7 w-32 rounded bg-slate-200" />
            <div className="mt-2 h-3 w-40 max-w-full rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="h-16 animate-pulse rounded-lg border border-slate-200 bg-white" />
      <div className="h-80 animate-pulse rounded-lg border border-slate-200 bg-white" />
    </div>
  );
}

function getMonthName(date = new Date()) {
  return date.toLocaleString("default", { month: "long", year: "numeric" });
}

function getLastMonthName(date = new Date()) {
  const lastMonth = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  return lastMonth.toLocaleString("default", { month: "long", year: "numeric" });
}

function FilterSelect({ label, value, onChange, options, ariaLabel, className }) {
  return (
    <div className="flex w-full flex-col gap-1 sm:w-auto">
      <label htmlFor={ariaLabel} className="text-[11px] font-medium uppercase tracking-[0.1em] text-slate-500">
        {label}
      </label>
      <select
        id={ariaLabel}
        value={value}
        onChange={onChange}
        aria-label={ariaLabel}
        className={`w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 sm:w-auto ${className || ""}`}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function SearchInput({ value, onChange, onClear, placeholder }) {
  return (
    <div className="relative flex-1 min-w-0">
      <label htmlFor="ad-accounts-search" className="sr-only">
        Search ad accounts
      </label>
      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        id="ad-accounts-search"
        type="search"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="w-full rounded-md border border-slate-200 bg-white py-2 pl-10 pr-10 text-sm text-slate-800 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
      />
      {value && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

function DataTable({ accounts, formatMoney, formatMoneyOrNA, StatusBadge }) {
  const columns = [
    { key: "account", label: "Account", width: "22%" },
    { key: "status", label: "Status", width: "10%" },
    { key: "user", label: "Assigned User", width: "15%" },
    { key: "spendCap", label: "Daily Limit", width: "10%", align: "right", numeric: true },
    { key: "cards", label: "Cards", width: "6%", align: "center" },
    { key: "defaultCard", label: "Default Card", width: "9%" },
    { key: "remaining", label: "Remaining", width: "10%", align: "right", numeric: true },
    { key: "topup", label: "Top-up Activity", width: "18%" },
  ];

  return (
    <div className="hidden overflow-x-auto xl:block">
      <table className="w-full table-fixed border-collapse text-sm" role="grid">
        <thead className="sticky top-0 z-10">
          <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500 2xl:text-[11px] 2xl:tracking-[0.08em]">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-3 py-3 text-left 2xl:px-4 2xl:py-3.5 ${col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : ""} ${col.numeric ? "font-mono tabular-nums" : ""}`}
                style={{ width: col.width }}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {accounts.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-16 text-center text-slate-400">
                No accounts match your filters
              </td>
            </tr>
          ) : (
            accounts.map((acc) => (
              <tr key={acc._id} className="transition-colors hover:bg-slate-50/50">
                <td className="px-3 py-3 align-top 2xl:px-4 2xl:py-3.5">
                  <p className="truncate font-medium text-slate-900" title={acc.metaAccountName || acc.name || "Unnamed account"}>
                    {acc.metaAccountName || acc.name || "Unnamed account"}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs text-primary tabular-nums">
                    ID: {(acc.metaAccountId || acc.accountId || "").replace(/^act_/, "") || "—"}
                  </p>
                  <p className="mt-1 truncate font-mono text-[11px] text-slate-500 tabular-nums">
                    Meta Balance: ${formatMoney(acc.metaBalance)}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    Prepaid:{" "}
                    {acc.prepaidBalance !== null && acc.prepaidBalance !== undefined
                      ? `$${formatMoney(acc.prepaidBalance)}`
                      : "N/A"}
                    {acc.isPrepayAccount ? " · Prepay" : " · Postpay"}
                  </p>
                </td>
                <td className="px-3 py-3 align-top 2xl:px-4 2xl:py-3.5">
                  <StatusBadge account={acc} />
                </td>
                <td className="px-3 py-3 align-top 2xl:px-4 2xl:py-3.5">
                  {acc.uid ? (
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-700 2xl:text-sm" title={acc.email || ""}>
                        {acc.email || "—"}
                      </p>
                      <p className="truncate font-mono text-[11px] text-slate-400 tabular-nums">
                        {String(acc.uid).slice(0, 16)}…
                      </p>
                      {acc.userGroupName && (
                        <p className="truncate text-[11px] text-slate-500">{acc.userGroupName}</p>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs italic text-slate-400 2xl:text-sm">Unassigned</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right align-top font-mono text-xs tabular-nums text-slate-700 2xl:px-4 2xl:py-3.5 2xl:text-sm">
                  ${formatMoney(acc.metaSpendCap ?? acc.spendCap)}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-center align-top font-mono text-xs tabular-nums text-slate-700 2xl:px-4 2xl:py-3.5 2xl:text-sm">
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <CreditCard size={12} />
                    {acc.cardCount ?? 0}
                  </span>
                </td>
                <td className="px-3 py-3 align-top 2xl:px-4 2xl:py-3.5">
                  <span className="block truncate text-xs font-medium text-slate-700 2xl:text-sm" title={acc.defaultCard || ""}>
                    {acc.defaultCard || <span className="italic text-slate-400">—</span>}
                  </span>
                  {acc.cards && acc.cards.length > 1 && (
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                      +{acc.cards.length - 1} more card{acc.cards.length - 1 > 1 ? "s" : ""}
                    </p>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-right align-top font-mono text-xs font-semibold tabular-nums 2xl:px-4 2xl:py-3.5 2xl:text-sm">
                  {acc.remainingBalance !== null && acc.remainingBalance !== undefined ? (
                    <>
                      {Number(acc.remainingBalance) < 0 ? (
                        <span className="text-red-600">${formatMoney(Math.abs(acc.remainingBalance))}</span>
                      ) : (
                        <span className="text-emerald-700">${formatMoney(acc.remainingBalance)}</span>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-400">N/A</span>
                  )}
                </td>
                <td className="px-3 py-3 align-top text-[11px] 2xl:px-4 2xl:py-3.5">
                  <div className="space-y-1 font-mono tabular-nums">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-slate-500">Last Amt:</span>
                      <span className="shrink-0 whitespace-nowrap font-medium text-emerald-600">
                        {acc.topupThisMonth ? `$${formatMoney(acc.topupThisMonth)}` : "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-slate-500">Last Date:</span>
                      <span className="shrink-0 whitespace-nowrap font-medium text-slate-700">
                        {acc.lastTopupDate ? formatDate(acc.lastTopupDate) : "N/A"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5 border-t border-slate-100 pt-1">
                      <span className="truncate text-slate-500">This Mo:</span>
                      <span className="shrink-0 whitespace-nowrap font-medium text-emerald-600">
                        ${formatMoney(acc.topupThisMonth ?? acc.currentMonthTopUp)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-slate-500">Last Mo:</span>
                      <span className="shrink-0 whitespace-nowrap font-medium text-slate-700">
                        ${formatMoney(acc.topupLastMonth)}
                      </span>
                    </div>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function MobileCardView({ accounts, formatMoney, formatMoneyOrNA, StatusBadge }) {
  return (
    <div className="grid grid-cols-1 gap-3 bg-slate-50/40 p-3 sm:p-4 md:grid-cols-2 xl:hidden">
      {accounts.map((acc) => (
        <article key={acc._id} className="min-w-0 space-y-3 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">
                {acc.metaAccountName || acc.name || "Unnamed account"}
              </p>
              <p className="mt-0.5 truncate font-mono text-xs text-primary tabular-nums">
                ID: {(acc.metaAccountId || acc.accountId || "").replace(/^act_/, "") || "—"}
              </p>
            </div>
            <div className="shrink-0">
              <StatusBadge account={acc} />
            </div>
          </div>

          <div className="space-y-3 rounded-lg bg-slate-50/80 px-3 py-3 text-[11px]">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">Daily Limit</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  ${formatMoney(acc.metaSpendCap ?? acc.spendCap)}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">Spent</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  ${formatMoney(acc.metaAmountSpent ?? acc.spent)}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">Cards</span>
                <span className="font-mono font-medium text-slate-700 tabular-nums">
                  {acc.cardCount ?? 0}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">Default Card</span>
                <span className="block truncate font-medium text-slate-700">
                  {acc.defaultCard || "—"}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 border-t border-slate-200 pt-2">
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">Remaining</span>
                {acc.remainingBalance !== null && acc.remainingBalance !== undefined ? (
                  <span className="font-mono font-semibold tabular-nums">
                    {Number(acc.remainingBalance) < 0 ? (
                      <span className="text-red-600">${formatMoney(Math.abs(acc.remainingBalance))}</span>
                    ) : (
                      <span className="text-emerald-700">${formatMoney(acc.remainingBalance)}</span>
                    )}
                  </span>
                ) : (
                  <span className="font-mono font-medium text-slate-400 tabular-nums">N/A</span>
                )}
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">Meta Balance</span>
                <span className="font-mono font-medium text-slate-700 tabular-nums">
                  ${formatMoney(acc.metaBalance)}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">Prepaid</span>
                <span className="font-mono font-medium text-slate-700 tabular-nums">
                  {acc.prepaidBalance !== null && acc.prepaidBalance !== undefined
                    ? `$${formatMoney(acc.prepaidBalance)}`
                    : "N/A"}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wide text-slate-400">Type</span>
                <span className="font-medium text-slate-700">
                  {acc.isPrepayAccount ? "Prepay" : "Postpay"}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5 border-t border-slate-100 pt-2 font-mono text-[11px] text-slate-500 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0">Assigned:</span>
              <span className="min-w-0 truncate text-right font-medium text-slate-700">
                {acc.uid ? acc.email || acc.uid : "Unassigned"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">Last Top-up:</span>
              <span className="shrink-0 whitespace-nowrap font-medium text-emerald-600">
                {acc.topupThisMonth ? `$${formatMoney(acc.topupThisMonth)}` : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">Last Top-up Date:</span>
              <span className="shrink-0 whitespace-nowrap font-medium text-slate-700">
                {acc.lastTopupDate ? formatDate(acc.lastTopupDate) : "N/A"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
              <span className="truncate">This Month:</span>
              <span className="shrink-0 whitespace-nowrap font-medium text-emerald-600">
                ${formatMoney(acc.topupThisMonth ?? acc.currentMonthTopUp)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">Last Month:</span>
              <span className="shrink-0 whitespace-nowrap font-medium text-slate-700">
                ${formatMoney(acc.topupLastMonth)}
              </span>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

export default function AdAccountsSummaryPage() {
  const { user } = useAuth();
  const settings = useSettings();
  const accent = settings?.secondaryColor || "#F48E2B";
  const primary = settings?.primaryColor || "#135B9A";
  const emerald = "#059669";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [assignmentFilter, setAssignmentFilter] = useState("all");
  const [prepaidFilter, setPrepaidFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [filterExpanded, setFilterExpanded] = useState(false);

  const accountsQuery = useQuery({
    queryKey: ["admin", "ad-accounts", "summary", user?.uid || ""],
    queryFn: async () => {
      const res = await authFetch("/api/admin/ad-accounts?includeUnassigned=true", {}, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load ad accounts summary.");
      return data.adAccounts || [];
    },
    enabled: Boolean(user?.uid),
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const accounts = accountsQuery.data ?? EMPTY_ARRAY;
  const loading = accountsQuery.isLoading;
  const refreshing = accountsQuery.isFetching && !accountsQuery.isLoading;
  const errorMessage = accountsQuery.isError
    ? accountsQuery.error?.message || "Failed to load ad accounts summary."
    : "";

  const metrics = useMemo(() => {
    let totalSpendCap = 0;
    let totalSpent = 0;
    let remainingTotal = 0;
    let remainingKnown = 0;
    let metaBalanceTotal = 0;
    let topupThisMonth = 0;
    let topupThisMonthAccounts = 0;
    let topupLastMonth = 0;
    let metaActive = 0;
    let metaDisabled = 0;
    let metaInactive = 0;
    let unassigned = 0;
    let topAdAccount = null;
    let topAdAccountSpent = -1;

    for (const acc of accounts) {
      const spendCap = Number(acc.metaSpendCap ?? acc.spendCap ?? 0);
      const spent = Number(acc.metaAmountSpent ?? acc.spent ?? 0);
      totalSpendCap += spendCap;
      totalSpent += spent;

      if (acc.remainingBalance !== null && acc.remainingBalance !== undefined) {
        const remaining = Number(acc.remainingBalance);
        if (Number.isFinite(remaining)) {
          remainingTotal += remaining;
          remainingKnown += 1;
        }
      }
      if (acc.metaBalance !== null && acc.metaBalance !== undefined) {
        const balance = Number(acc.metaBalance);
        if (Number.isFinite(balance)) metaBalanceTotal += balance;
      }
      const thisMonth = Number(acc.topupThisMonth ?? acc.currentMonthTopUp ?? 0);
      if (Number.isFinite(thisMonth) && thisMonth > 0) topupThisMonthAccounts += 1;
      topupThisMonth += Number.isFinite(thisMonth) ? thisMonth : 0;
      const lastMonth = Number(acc.topupLastMonth ?? 0);
      topupLastMonth += Number.isFinite(lastMonth) ? lastMonth : 0;
      if (acc.metaStatus === 1) metaActive += 1;
      else if (acc.metaStatus === 2) metaDisabled += 1;
      else if (acc.metaStatus === 3) metaInactive += 1;
      if (!acc.uid) unassigned += 1;

      if (spent > topAdAccountSpent) {
        topAdAccountSpent = spent;
        topAdAccount = acc;
      }
    }

    return {
      total: accounts.length,
      assigned: accounts.length - unassigned,
      unassigned,
      totalSpendCap,
      totalSpent,
      remainingTotal,
      remainingKnown,
      metaBalanceTotal,
      topupThisMonth,
      topupThisMonthAccounts,
      topupLastMonth,
      metaActive,
      metaDisabled,
      metaInactive,
      topAdAccount,
      topAdAccountSpent,
    };
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts
      .filter((acc) => {
        if (q) {
          const haystack = [
            acc.name,
            acc.metaAccountName,
            acc.metaAccountId,
            acc.accountId,
            acc.email,
            acc.uid,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        if (statusFilter !== "all" && statusKeyOf(acc) !== statusFilter) return false;
        if (assignmentFilter === "assigned" && !acc.uid) return false;
        if (assignmentFilter === "unassigned" && acc.uid) return false;
        if (prepaidFilter !== "all") {
          const status = acc.prepaidBalanceStatus || "unavailable";
          if (prepaidFilter === "available" && status !== "available") return false;
          if (prepaidFilter === "unavailable" && status !== "unavailable") return false;
          if (prepaidFilter === "prepay" && !acc.isPrepayAccount) return false;
          if (prepaidFilter === "nonprepay" && acc.isPrepayAccount) return false;
        }
        return true;
      })
      .sort((a, b) =>
        String(a.metaAccountName || a.name || "").localeCompare(String(b.metaAccountName || b.name || ""))
      );
  }, [accounts, search, statusFilter, assignmentFilter, prepaidFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredAccounts.length / ITEMS_PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedAccounts = filteredAccounts.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  const thisMonthName = getMonthName();
  const lastMonthName = getLastMonthName();

  const topupTrend = metrics.topupLastMonth > 0
    ? ((metrics.topupThisMonth - metrics.topupLastMonth) / metrics.topupLastMonth) * 100
    : null;

  const spendCapUtilization = metrics.totalSpendCap > 0
    ? (metrics.totalSpent / metrics.totalSpendCap) * 100
    : 0;

  const kpis = [
    {
      label: "Total Accounts",
      value: metrics.total.toLocaleString(),
      sub: `${metrics.assigned.toLocaleString()} assigned · ${metrics.unassigned.toLocaleString()} unassigned`,
      icon: Users,
      iconBg: "#135B9A",
      iconColor: "#135B9A",
    },
    {
      label: "Active Meta Accounts",
      value: metrics.metaActive.toLocaleString(),
      sub: `${metrics.metaDisabled.toLocaleString()} disabled · ${metrics.metaInactive.toLocaleString()} inactive`,
      icon: Target,
      iconBg: "#059669",
      iconColor: "#059669",
    },
    {
      label: "Total Spent",
      value: `$${formatMoney(metrics.totalSpent)}`,
      sub: metrics.totalSpendCap > 0
        ? `${spendCapUtilization.toFixed(1)}% of spend cap (${formatMoney(metrics.totalSpendCap)})`
        : "No spend cap configured",
      icon: DollarSign,
      iconBg: "#059669",
      iconColor: "#059669",
    },
    {
      label: "Remaining Balance",
      value: `$${formatMoney(metrics.remainingTotal)}`,
      sub: `${metrics.remainingKnown.toLocaleString()} accounts reporting`,
      icon: Wallet,
      iconBg: "#059669",
      iconColor: "#059669",
    },
    {
      label: "Meta Balance",
      value: `$${formatMoney(metrics.metaBalanceTotal)}`,
      sub: "Combined Meta wallet balances",
      icon: PiggyBank,
      iconBg: "#135B9A",
      iconColor: "#135B9A",
    },
    {
      label: `Top-Up ${thisMonthName}`,
      value: `$${formatMoney(metrics.topupThisMonth)}`,
      sub: `${metrics.topupThisMonthAccounts.toLocaleString()} accounts topped up`,
      trend: topupTrend,
      trendLabel: `vs ${lastMonthName}`,
      icon: Banknote,
      iconBg: "#F48E2B",
      iconColor: "#F48E2B",
    },
    {
      label: `Top-Up ${lastMonthName}`,
      value: `$${formatMoney(metrics.topupLastMonth)}`,
      sub: "Previous calendar month",
      icon: Banknote,
      iconBg: "#6B7280",
      iconColor: "#6B7280",
    },
    {
      label: "Top Ad Account",
      value: metrics.topAdAccount
        ? metrics.topAdAccount.metaAccountName || metrics.topAdAccount.name || "Unnamed"
        : "—",
      sub: metrics.topAdAccount
        ? `Spent: $${formatMoney(metrics.topAdAccountSpent)} · ${metrics.topAdAccount.metaAccountId || metrics.topAdAccount.accountId || ""}`.replace(/^act_/, "")
        : "No accounts",
      icon: Award,
      iconBg: "#135B9A",
      iconColor: "#135B9A",
    },
  ];

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Report &amp; Insights</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Ad Accounts Summary</h1>
          <p className="mt-1 text-sm text-slate-500">
            Aggregated spend caps, balances, and top-up activity across all ad accounts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {accountsQuery.dataUpdatedAt ? (
            <span className="inline-flex items-center gap-1 text-xs text-slate-400 font-mono tabular-nums">
              <Clock size={12} />
              Updated {formatDateTime(accountsQuery.dataUpdatedAt)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => accountsQuery.refetch()}
            disabled={accountsQuery.isFetching}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {/* Error Alert */}
      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span className="flex min-w-0 flex-1 items-start gap-2 break-words">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => accountsQuery.refetch()}
            className="shrink-0 rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* KPI Grid */}
      <section aria-label="Ad account summary metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {kpis.map((card) => (
          <KpiCard key={card.label} {...card} />
        ))}
      </section>

      {/* Filters & Table Section */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {/* Filter Bar */}
        <div className="border-b border-slate-200 px-4 py-4 sm:px-6">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <SearchInput
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                onClear={() => {
                  setSearch("");
                  setPage(1);
                }}
                placeholder="Search by account name, ID, email, or UID…"
              />
              <div className="flex flex-wrap items-end gap-3">
                <FilterSelect
                  label="Status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  ariaLabel="filter-status"
                  options={[
                    { value: "all", label: "All Statuses" },
                    { value: "active", label: "Active" },
                    { value: "disabled", label: "Disabled" },
                    { value: "inactive", label: "Inactive" },
                    { value: "unknown", label: "No Meta data" },
                    { value: "other", label: "Other" },
                  ]}
                />
                <FilterSelect
                  label="Assignment"
                  value={assignmentFilter}
                  onChange={(e) => {
                    setAssignmentFilter(e.target.value);
                    setPage(1);
                  }}
                  ariaLabel="filter-assignment"
                  options={[
                    { value: "all", label: "All Assignments" },
                    { value: "assigned", label: "Assigned" },
                    { value: "unassigned", label: "Unassigned" },
                  ]}
                />
                <button
                  type="button"
                  onClick={() => setFilterExpanded(!filterExpanded)}
                  className="inline-flex h-[38px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  aria-expanded={filterExpanded}
                >
                  <Filter size={14} />
                  <span>More Filters</span>
                  {filterExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>
              {filterExpanded && (
                <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                  <FilterSelect
                    label="Prepaid Status"
                    value={prepaidFilter}
                    onChange={(e) => {
                      setPrepaidFilter(e.target.value);
                      setPage(1);
                    }}
                    ariaLabel="filter-prepaid"
                    options={[
                      { value: "all", label: "All Prepaid Status" },
                      { value: "available", label: "Prepaid Available" },
                      { value: "unavailable", label: "Prepaid Unavailable" },
                      { value: "prepay", label: "Prepay Accounts" },
                      { value: "nonprepay", label: "Non-Prepay Accounts" },
                    ]}
                  />
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 xl:flex-none xl:justify-end xl:gap-4">
              <p className="font-mono text-xs text-slate-400 tabular-nums">
                Showing <span className="text-slate-600">{filteredAccounts.length.toLocaleString()}</span> of{" "}
                <span className="text-slate-600">{accounts.length.toLocaleString()}</span> accounts
              </p>
              {filteredAccounts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                    setAssignmentFilter("all");
                    setPrepaidFilter("all");
                    setPage(1);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <X size={12} />
                  Clear Filters
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Table / Cards */}
        {filteredAccounts.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-50 text-slate-400">
              <Megaphone size={20} />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-700">
              {accounts.length === 0 ? "No ad accounts found" : "No accounts match your filters"}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {accounts.length === 0
                ? "Ad accounts synced from Meta will appear here."
                : "Try adjusting the search or filter options."}
            </p>
            {accounts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                  setAssignmentFilter("all");
                  setPrepaidFilter("all");
                  setPage(1);
                }}
                className="mt-4 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <MobileCardView
              accounts={paginatedAccounts}
              formatMoney={formatMoney}
              formatMoneyOrNA={formatMoneyOrNA}
              StatusBadge={StatusBadge}
            />
            <DataTable
              accounts={paginatedAccounts}
              formatMoney={formatMoney}
              formatMoneyOrNA={formatMoneyOrNA}
              StatusBadge={StatusBadge}
            />
          </>
        )}

        {/* Pagination */}
        <div className="border-t border-slate-200 px-4 py-4 sm:px-6">
          <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
        </div>
      </section>
    </div>
  );
}