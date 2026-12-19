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
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-75" />
      {statusLabelOf(account)}
    </span>
  );
}

function StatCard({ label, value, sub, icon: Icon, accent }) {
  return (
    <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 sm:text-sm">{label}</p>
          <p className="mt-1 break-words text-xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
            {value}
          </p>
          {sub ? <p className="mt-1 text-xs text-slate-400">{sub}</p> : null}
        </div>
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: `${accent}14`, color: accent }}
        >
          <Icon size={18} />
        </span>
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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="animate-pulse rounded-xl border border-slate-200 bg-white p-5">
            <div className="h-3 w-24 rounded bg-slate-200" />
            <div className="mt-3 h-7 w-28 rounded bg-slate-200" />
            <div className="mt-2 h-3 w-32 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white" />
      <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white" />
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
  const [page, setPage] = useState(1);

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

    for (const acc of accounts) {
      totalSpendCap += Number(acc.metaSpendCap ?? acc.spendCap ?? 0);
      totalSpent += Number(acc.metaAmountSpent ?? acc.spent ?? 0);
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
        return true;
      })
      .sort((a, b) =>
        String(a.metaAccountName || a.name || "").localeCompare(String(b.metaAccountName || b.name || ""))
      );
  }, [accounts, search, statusFilter, assignmentFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredAccounts.length / ITEMS_PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedAccounts = filteredAccounts.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  const kpis = [
    {
      label: "Total Accounts",
      value: metrics.total.toLocaleString(),
      sub: `${metrics.assigned.toLocaleString()} assigned · ${metrics.unassigned.toLocaleString()} unassigned`,
      icon: Megaphone,
      accent: primary,
    },
    {
      label: "Total Spend Cap",
      value: `$${formatMoney(metrics.totalSpendCap)}`,
      sub: "Across all ad accounts",
      icon: Layers,
      accent: primary,
    },
    {
      label: "Total Spent",
      value: `$${formatMoney(metrics.totalSpent)}`,
      sub:
        metrics.totalSpendCap > 0
          ? `${((metrics.totalSpent / metrics.totalSpendCap) * 100).toFixed(1)}% of spend cap`
          : "No spend cap configured",
      icon: DollarSign,
      accent: emerald,
    },
    {
      label: "Remaining Balance",
      value: `$${formatMoney(metrics.remainingTotal)}`,
      sub: `${metrics.remainingKnown.toLocaleString()} accounts reporting`,
      icon: Wallet,
      accent: emerald,
    },
    {
      label: "Meta Balance",
      value: `$${formatMoney(metrics.metaBalanceTotal)}`,
      sub: "Combined Meta wallet balances",
      icon: Wallet,
      accent: primary,
    },
    {
      label: "Top-Up This Month",
      value: `$${formatMoney(metrics.topupThisMonth)}`,
      sub: `${metrics.topupThisMonthAccounts.toLocaleString()} accounts topped up`,
      icon: ArrowUpCircle,
      accent,
    },
    {
      label: "Top-Up Last Month",
      value: `$${formatMoney(metrics.topupLastMonth)}`,
      sub: "Previous calendar month",
      icon: ArrowUpCircle,
      accent,
    },
    {
      label: "Active Meta Accounts",
      value: metrics.metaActive.toLocaleString(),
      sub: `${metrics.metaDisabled.toLocaleString()} disabled · ${metrics.metaInactive.toLocaleString()} inactive`,
      icon: Users,
      accent: emerald,
    },
  ];

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary">
            Report &amp; Insights
          </p>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            Ad Accounts Summary
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Aggregated spend caps, balances, and top-up activity across all ad accounts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {accountsQuery.dataUpdatedAt ? (
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              <Clock size={12} />
              Updated {formatDateTime(accountsQuery.dataUpdatedAt)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => accountsQuery.refetch()}
            disabled={accountsQuery.isFetching}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm"
        >
          <span className="flex min-w-0 flex-1 items-start gap-2 break-words">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => accountsQuery.refetch()}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : null}

      <section aria-label="Ad account summary metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {kpis.map((card) => (
          <StatCard key={card.label} {...card} />
        ))}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative min-w-0 flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by account name, ID, email, or UID..."
                aria-label="Search ad accounts"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-8 text-sm text-slate-800 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by account status"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="disabled">Disabled</option>
                <option value="inactive">Inactive</option>
                <option value="unknown">No Meta data</option>
                <option value="other">Other</option>
              </select>
              <select
                value={assignmentFilter}
                onChange={(e) => {
                  setAssignmentFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by assignment"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              >
                <option value="all">All Assignments</option>
                <option value="assigned">Assigned</option>
                <option value="unassigned">Unassigned</option>
              </select>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Showing {filteredAccounts.length.toLocaleString()} of {accounts.length.toLocaleString()} accounts
          </p>
        </div>

        {filteredAccounts.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-50 text-slate-400">
              <Megaphone size={20} />
            </span>
            <p className="mt-3 text-sm font-medium text-slate-700">
              {accounts.length === 0 ? "No ad accounts found" : "No accounts match your filters"}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {accounts.length === 0
                ? "Ad accounts synced from Meta will appear here."
                : "Try adjusting the search or filter options."}
            </p>
            {accounts.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                  setAssignmentFilter("all");
                }}
                className="mt-4 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Clear filters
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {/* Mobile card view */}
            <div className="divide-y divide-slate-100 md:hidden">
              {paginatedAccounts.map((acc) => (
                <article key={acc._id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {acc.metaAccountName || acc.name || "Unnamed account"}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs text-primary">
                        ID: {(acc.metaAccountId || acc.accountId || "").replace(/^act_/, "") || "—"}
                      </p>
                    </div>
                    <StatusBadge account={acc} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-3 py-2 text-[11px]">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide text-slate-400">Spend Cap</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        ${formatMoney(acc.metaSpendCap ?? acc.spendCap)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide text-slate-400">Spent</span>
                      <span className="font-semibold text-slate-900 tabular-nums">
                        ${formatMoney(acc.metaAmountSpent ?? acc.spent)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] uppercase tracking-wide text-slate-400">Remaining</span>
                      <span className="font-semibold text-emerald-700 tabular-nums">
                        {formatMoneyOrNA(acc.remainingBalance)}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-3 py-2 text-[11px]">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide text-slate-400">Meta Balance</span>
                      <span className="font-medium text-slate-700 tabular-nums">
                        ${formatMoney(acc.metaBalance)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-wide text-slate-400">This Month</span>
                      <span className="font-medium text-emerald-600 tabular-nums">
                        ${formatMoney(acc.topupThisMonth ?? acc.currentMonthTopUp)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] uppercase tracking-wide text-slate-400">Last Month</span>
                      <span className="font-medium text-slate-700 tabular-nums">
                        ${formatMoney(acc.topupLastMonth)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="min-w-0 truncate">
                      {acc.uid ? acc.email || acc.uid : "Unassigned"}
                    </span>
                    <span className="shrink-0">
                      Last top-up:{" "}
                      {acc.lastTopupDate ? (
                        <span className="font-medium text-slate-700">{formatDate(acc.lastTopupDate)}</span>
                      ) : (
                        <span className="text-slate-400">N/A</span>
                      )}
                    </span>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop table view */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1080px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                    <th className="px-4 py-3">Account</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Assigned To</th>
                    <th className="px-4 py-3 text-right">Spend Cap</th>
                    <th className="px-4 py-3 text-right">Spent</th>
                    <th className="px-4 py-3 text-right">Remaining</th>
                    <th className="px-4 py-3 text-right">Meta Balance</th>
                    <th className="px-4 py-3 text-right">Top-Up Activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedAccounts.map((acc) => (
                    <tr key={acc._id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="max-w-[240px] truncate font-medium text-slate-900">
                          {acc.metaAccountName || acc.name || "Unnamed account"}
                        </p>
                        <p className="mt-0.5 max-w-[240px] truncate font-mono text-xs text-primary">
                          ID: {(acc.metaAccountId || acc.accountId || "").replace(/^act_/, "") || "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge account={acc} />
                      </td>
                      <td className="px-4 py-3">
                        {acc.uid ? (
                          <div className="max-w-[180px]">
                            <p className="truncate text-xs font-medium text-slate-700">
                              {acc.email || "—"}
                            </p>
                            <p className="truncate font-mono text-[11px] text-slate-400">
                              {String(acc.uid).slice(0, 14)}...
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs italic text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                        ${formatMoney(acc.metaSpendCap ?? acc.spendCap)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                        ${formatMoney(acc.metaAmountSpent ?? acc.spent)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-emerald-700">
                        {formatMoneyOrNA(acc.remainingBalance)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                        ${formatMoney(acc.metaBalance)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs">
                        <p className="whitespace-nowrap font-medium text-emerald-600 tabular-nums">
                          This month: ${formatMoney(acc.topupThisMonth ?? acc.currentMonthTopUp)}
                        </p>
                        <p className="mt-0.5 whitespace-nowrap text-slate-500 tabular-nums">
                          Last month: ${formatMoney(acc.topupLastMonth)}
                        </p>
                        <p className="mt-0.5 whitespace-nowrap text-slate-400">
                          {acc.lastTopupDate
                            ? `Last: ${formatDate(acc.lastTopupDate)}`
                            : "No top-ups yet"}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
    </div>
  );
}
