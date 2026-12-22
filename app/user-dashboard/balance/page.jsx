"use client";

import { ArrowDownLeft, CalendarDays, ChevronRight, PlusCircle, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import useSSE from "@/app/Component/Hooks/useSSE";
import { formatDateTime } from "@/lib/dateFormat";
import { useUserCurrency } from "../components/UserCurrencyProvider";
import { formatAmount, formatUsd, getDepositDisplayAmounts, usdToUsdt } from "@/lib/currency";

function SkeletonCard() {
  return (
    <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4 lg:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="h-2.5 w-16 rounded bg-slate-200 sm:h-3 sm:w-24" />
        <div className="h-7 w-7 shrink-0 rounded-lg bg-slate-200 sm:h-9 sm:w-9 lg:h-10 lg:w-10" />
      </div>
      <div className="mt-2.5 h-6 w-20 rounded bg-slate-200 sm:mt-4 sm:h-8 sm:w-28" />
      <div className="mt-2.5 h-3 w-16 rounded bg-slate-200 sm:mt-4 sm:w-20" />
    </div>
  );
}

function SkeletonPanel() {
  return (
    <div className="animate-pulse rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-3 sm:mb-4">
        <div className="h-5 w-32 rounded bg-slate-200 sm:w-40" />
        <div className="h-3 w-14 rounded bg-slate-200" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-2.5 sm:p-3">
            <div className="min-w-0 space-y-2">
              <div className="h-4 w-20 rounded bg-slate-200" />
              <div className="h-3 w-28 rounded bg-slate-200" />
            </div>
            <div className="h-5 w-20 shrink-0 rounded bg-slate-200" />
          </div>
        ))}
      </div>
    </div>
  );
}

function SummaryCard({ icon: Icon, iconClass, label, value, valueClass = "text-slate-900", note, noteClass = "text-slate-500", featured = false }) {
  return (
    <article className={`relative min-w-0 overflow-hidden rounded-xl border bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4 lg:p-5 ${featured ? "border-orange-300/60" : "border-slate-200"}`}>
      {featured && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-[#EA580C]" />}
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[10px] font-semibold uppercase leading-tight tracking-wider text-slate-400 line-clamp-2 sm:text-xs" title={label}>{label}</p>
        <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 lg:h-10 lg:w-10 ${iconClass}`}>
          <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px] lg:h-5 lg:w-5" aria-hidden="true" />
        </span>
      </div>
      <p className={`mt-2 break-words text-base font-bold tabular-nums sm:mt-3.5 sm:text-xl lg:text-2xl ${valueClass}`}>{value}</p>
      <p className={`mt-1.5 max-w-full truncate text-[10px] font-medium sm:mt-2 sm:text-xs ${noteClass}`}>{note}</p>
    </article>
  );
}

function ActivityRow({ amount, date, badge, positive, badgeClass = "bg-emerald-50 text-emerald-700" }) {
  return (
    <div className="flex w-full min-w-0 max-w-full items-center justify-between gap-2 overflow-hidden rounded-xl border border-slate-100 bg-slate-50 p-2.5 sm:p-3">
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-bold tabular-nums sm:text-[15px] ${positive ? "text-emerald-700" : "text-red-600"}`}>{amount}</p>
        <p className="mt-0.5 truncate text-[11px] tabular-nums text-slate-400">{date || "—"}</p>
      </div>
      <span className={`max-w-[45%] shrink-0 truncate rounded-full px-2 py-0.5 text-center text-[10px] font-medium capitalize sm:text-xs ${badgeClass}`} title={badge}>
        {badge}
      </span>
    </div>
  );
}

function HistoryPanel({ title, onViewAll, loading, emptyText, children }) {
  return (
    <section className="flex min-w-0 max-w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-6">
      <div className="mb-3 flex flex-col gap-1.5 sm:mb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <h2 className="min-w-0 text-base font-bold text-slate-900 sm:text-lg">{title}</h2>
        <button type="button" onClick={onViewAll}
          className="inline-flex w-max items-center gap-0.5 rounded text-xs font-semibold text-blue-600 transition hover:text-blue-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-200">
          View All <ChevronRight size={13} aria-hidden="true" />
        </button>
      </div>
      {loading ? (
        <p className="text-sm text-slate-500">Loading transactions...</p>
      ) : children.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center text-xs text-slate-500 sm:text-sm">
          {emptyText}
        </div>
      ) : (
        <div className="w-full min-w-0 max-w-full space-y-2 overflow-hidden">{children}</div>
      )}
    </section>
  );
}

export default function BalancePage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const uid = user?.uid;
  const {
    dashboard: currencyDashboard,
    isLoading: currencyLoading,
    isGlobal,
    usdtRate,
    conversionLabel,
    toDisplayAmount,
  } = useUserCurrency();

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return '0.00';
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const dashboardQuery = useQuery({
    queryKey: ["user", "dashboard", uid],
    queryFn: async () => {
      const res = await fetch(`/api/user/dashboard?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load data.");
      return data.dashboard;
    },
    enabled: Boolean(uid),
    refetchInterval: 60000,
  });
  const dashboard = dashboardQuery.data || { availableBalance: 0, totalEarned: 0 };

  const depositsQuery = useQuery({
    queryKey: ["user", "deposits", uid],
    queryFn: async () => {
      const res = await fetch(`/api/user/deposit?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (!data.success) throw new Error("Failed to load deposits");
      return data.deposits || [];
    },
    enabled: Boolean(uid),
  });
  const deposits = depositsQuery.data || [];

  const walletLogsQuery = useQuery({
    queryKey: ["user", "wallet-logs", uid],
    queryFn: async () => {
      const params = new URLSearchParams({ uid, limit: "100" });
      const res = await fetch(`/api/user/balance-logs?${params}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load wallet history");
      return data.logs || [];
    },
    enabled: Boolean(uid),
  });
  const walletLogs = walletLogsQuery.data || [];

  const manualLogsQuery = useQuery({
    queryKey: ["user", "manual-logs", uid],
    queryFn: async () => {
      const params = new URLSearchParams({ uid, type: "admin", limit: "100" });
      const res = await fetch(`/api/user/balance-logs?${params}`);
      const data = await res.json();
      if (!data.success) throw new Error("Failed to load manual deposits");
      return data.logs || [];
    },
    enabled: Boolean(uid),
  });
  const manualLogs = manualLogsQuery.data || [];

  const currencyPending = currencyLoading && !currencyDashboard;
  const isLoading =
    authLoading ||
    currencyPending ||
    (dashboardQuery.isLoading && depositsQuery.isLoading);
  const error = dashboardQuery.isError ? dashboardQuery.error.message : "";

  useSSE({
    uid,
    onEvent: (type) => {
      if (type === "balance") {
        queryClient.invalidateQueries({ queryKey: ["user", "dashboard", uid] });
        queryClient.invalidateQueries({ queryKey: ["user", "deposits", uid] });
        queryClient.invalidateQueries({ queryKey: ["user", "wallet-logs", uid] });
        queryClient.invalidateQueries({ queryKey: ["user", "manual-logs", uid] });
      }
    },
  });

  if (authLoading) return <div className="py-10 text-slate-600 font-medium">Loading balance...</div>;

  if (isLoading) {
    return (
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <div className="animate-pulse">
          <div className="h-3 w-16 rounded bg-slate-200" />
          <div className="h-7 w-48 max-w-full rounded bg-slate-200 mt-2" />
          <div className="h-4 w-64 max-w-full rounded bg-slate-200 mt-2" />
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4 lg:gap-5">
          {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-2">
          <SkeletonPanel />
          <SkeletonPanel />
        </div>
      </div>
    );
  }

  const approvedDepositRows = deposits.filter((d) => d.status === "approved");
  const approvedDeposits = approvedDepositRows.reduce((s, d) => s + Number(d.amount), 0);
  const approvedDepositsUSDT = approvedDepositRows.reduce(
    (s, d) => s + getDepositDisplayAmounts(d, usdtRate).amountUSDT,
    0
  );

  const currentMonthName = new Date().toLocaleString("en-US", { month: "long" });
  const now = new Date();
  const currentMonthRows = deposits.filter((d) => {
    if (d.status !== "approved" || !d.createdAt) return false;
    const dt = new Date(d.createdAt);
    return dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear();
  });
  const currentMonthDeposit = currentMonthRows.reduce((s, d) => s + Number(d.amount || 0), 0);
  const currentMonthDepositUSDT = currentMonthRows.reduce(
    (s, d) => s + getDepositDisplayAmounts(d, usdtRate).amountUSDT,
    0
  );

  const totalManualBalancePush = manualLogs
    .filter((l) => Number(l.amount) > 0)
    .reduce((s, l) => s + Number(l.amount || 0), 0);

  const walletHistoryRows = walletLogs.slice(0, 5);
  const manualTopupRows = manualLogs.slice(0, 5);
  const formatLogAmount = (val) => {
    const abs = Math.abs(Number(val || 0));
    if (isGlobal) return `${formatAmount(toDisplayAmount(abs))} USDT`;
    return `$${formatMoney(abs)}`;
  };
  const logDateLabel = (createdAt, absUsd) => {
    const base = formatDateTime(createdAt);
    if (!isGlobal) return base;
    return `${base || "—"} · ≈ ${formatUsd(absUsd)} USD`;
  };

  const walletLogTypeMeta = (type) => {
    const meta = {
      deposit: { label: "Wallet Deposit", badgeClass: "bg-emerald-50 text-emerald-700" },
      admin: { label: "Manual Topup", badgeClass: "bg-amber-50 text-amber-700" },
      ad_account_topup: { label: "Ad Account Topup", badgeClass: "bg-blue-50 text-blue-700" },
      withdrawal: { label: "Withdrawal", badgeClass: "bg-red-50 text-red-700" },
      payment: { label: "Payment", badgeClass: "bg-sky-50 text-sky-700" },
      refund: { label: "Refund", badgeClass: "bg-teal-50 text-teal-700" },
    }[type];
    if (meta) return meta;
    const label = (type || "Transaction").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return { label, badgeClass: "bg-slate-100 text-slate-600" };
  };

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 sm:text-sm">Wallet</p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl lg:text-3xl">Overview</h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">Summary of your financial activity within Adsbuzz.</p>
          {isGlobal && (
            <p className="mt-1.5 inline-flex flex-wrap items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              Global Client · USDT Account · {conversionLabel}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => router.push("/user-dashboard/deposits")}
          className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#EA580C] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C2410C] active:bg-[#9A3412] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 focus-visible:ring-offset-2 sm:w-auto"
        >
          <PlusCircle size={16} aria-hidden="true" />
          Wallet Deposit
        </button>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm">
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button type="button" onClick={() => dashboardQuery.refetch()}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 active:bg-red-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4 lg:gap-5">
        <SummaryCard
          icon={Wallet}
          iconClass="bg-blue-50 text-blue-600"
          label="Available Balance"
          value={
            isGlobal
              ? `${formatAmount(usdToUsdt(dashboard.availableBalance, usdtRate))} USDT`
              : `$${formatMoney(dashboard.availableBalance)}`
          }
          note={
            isGlobal
              ? `≈ ${formatUsd(dashboard.availableBalance)} USD · ${conversionLabel}`
              : "Current Wallet"
          }
          noteClass="text-emerald-600"
        />
        <SummaryCard
          icon={ArrowDownLeft}
          iconClass="bg-emerald-50 text-emerald-600"
          label="Total Deposited"
          value={
            isGlobal
              ? `${formatAmount(approvedDepositsUSDT)} USDT`
              : `$${formatMoney(approvedDeposits)}`
          }
          valueClass="text-emerald-700"
          note={
            isGlobal
              ? `≈ ${formatUsd(approvedDeposits)} USD · All approved deposits`
              : "All approved deposits"
          }
          noteClass="text-emerald-600"
        />
        <SummaryCard
          icon={CalendarDays}
          iconClass="bg-orange-50 text-orange-600"
          label={`Current Month Deposit (${currentMonthName})`}
          value={
            isGlobal
              ? `${formatAmount(currentMonthDepositUSDT)} USDT`
              : `$${formatMoney(currentMonthDeposit)}`
          }
          valueClass="text-orange-700"
          note={
            isGlobal
              ? `≈ ${formatUsd(currentMonthDeposit)} USD · Approved deposits in ${currentMonthName}`
              : `Approved deposits in ${currentMonthName}`
          }
          noteClass="text-orange-600"
          featured
        />
        <SummaryCard
          icon={PlusCircle}
          iconClass="bg-slate-100 text-slate-600"
          label="Total Manual Balance Push"
          value={
            isGlobal
              ? `${formatAmount(toDisplayAmount(totalManualBalancePush))} USDT`
              : `$${formatMoney(totalManualBalancePush)}`
          }
          note={
            isGlobal
              ? `≈ ${formatUsd(totalManualBalancePush)} USD · Admin added balance`
              : "Admin added balance"
          }
        />
      </div>

      <div className="grid grid-cols-1 items-stretch gap-4 sm:gap-6 xl:grid-cols-2">
        <HistoryPanel
          title="Wallet Balance History"
          onViewAll={() => router.push("/user-dashboard/balance-history")}
          loading={walletLogsQuery.isLoading}
          emptyText="No wallet balance history yet."
        >
          {walletHistoryRows.map((l) => {
            const positive = Number(l.amount) >= 0;
            const meta = walletLogTypeMeta(l.type);
            const absAmount = Math.abs(Number(l.amount || 0));
            return (
              <ActivityRow
                key={l._id}
                amount={`${positive ? "+" : "-"}${formatLogAmount(absAmount)}`}
                date={logDateLabel(l.createdAt, absAmount)}
                badge={meta.label}
                positive={positive}
                badgeClass={meta.badgeClass}
              />
            );
          })}
        </HistoryPanel>

        <HistoryPanel
          title="Manual Topup History"
          onViewAll={() => router.push("/user-dashboard/manual-topup-history")}
          loading={manualLogsQuery.isLoading}
          emptyText="No manual topup history yet."
        >
          {manualTopupRows.map((l) => {
            const positive = Number(l.amount) >= 0;
            const absAmount = Math.abs(Number(l.amount || 0));
            return (
              <ActivityRow
                key={l._id}
                amount={`${positive ? "+" : "-"}${formatLogAmount(absAmount)}`}
                date={logDateLabel(l.createdAt, absAmount)}
                badge="Manual Topup"
                positive={positive}
                badgeClass="bg-amber-50 text-amber-700"
              />
            );
          })}
        </HistoryPanel>
      </div>
    </div>
  );
}
