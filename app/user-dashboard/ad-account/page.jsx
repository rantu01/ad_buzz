"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import {
  CircleHelp,
  Eye,
  History,
  Link2,
  Megaphone,
  Pencil,
  RefreshCw,
  X,
} from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import useSSE from "@/app/Component/Hooks/useSSE";
import useAdAccountRealtime from "@/app/Component/Hooks/useAdAccountRealtime";
import { formatDateTime } from "@/lib/dateFormat";
import { authFetch } from "@/lib/authFetch";
import NewTicketModal from "@/app/user-dashboard/support-tickets/NewTicketModal";
import AdAccountTable from "./AdAccountTable";
import BMAccessModal from "./BMAccessModal";
import { useUserCurrency } from "../components/UserCurrencyProvider";
import { formatAmount, formatUsd, usdToUsdt, usdtToUsd } from "@/lib/currency";

const MENU_WIDTH = 224;
const MENU_HEIGHT = 310;
const HISTORY_PAGE_SIZE = 10;

function MenuItem({ icon: Icon, iconClassName, children, onClick }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-sm text-slate-700 transition-colors hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
    >
      <Icon size={16} strokeWidth={2} className={`shrink-0 ${iconClassName || "text-slate-500"}`} />
      <span>{children}</span>
    </button>
  );
}

function DetailRow({ label, value, mono = false, className = "" }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</p>
      <p className={`mt-1 text-sm text-slate-900 ${mono ? "font-mono" : ""} ${className}`}>{value ?? "—"}</p>
    </div>
  );
}

export default function AdAccountPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const uid = user?.uid;

  const settings = useSettings();
  const defaultDollarRate = settings?.dollarRate || 129;
  const {
    dashboard: currencyDashboard,
    isLoading: currencyLoading,
    isGlobal,
    usdtRate,
    conversionLabel,
  } = useUserCurrency();

  const [topUpModal, setTopUpModal] = useState(null);
  const [topUpAmount, setTopUpAmount] = useState("");
  const [topUpLoading, setTopUpLoading] = useState(false);
  const [topUpError, setTopUpError] = useState("");
  const [topUpKey, setTopUpKey] = useState("");

  const [openMenuId, setOpenMenuId] = useState(null);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });

  const [detailsModal, setDetailsModal] = useState(null);
  const [ticketModal, setTicketModal] = useState(null);
  const [bmAccessModal, setBmAccessModal] = useState(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState(() => new Date());
  const [refreshing, setRefreshing] = useState(false);

  const [historyModal, setHistoryModal] = useState(null);
  const [historyData, setHistoryData] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);

  const adAccountsQuery = useQuery({
    queryKey: ["user", "ad-accounts", uid],
    queryFn: async () => {
      const res = await authFetch(`/api/user/ad-accounts?uid=${encodeURIComponent(uid)}`, {}, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load ad accounts");
      return data.adAccounts || [];
    },
    enabled: Boolean(uid) && Boolean(user),
    // Realtime updates arrive via SSE row-level patches (useAdAccountRealtime).
  });
  const adAccounts = adAccountsQuery.data || [];
  const isLoading = authLoading || !uid || (currencyLoading && !currencyDashboard);

  const dashboardQuery = useQuery({
    queryKey: ["user", "dashboard", uid],
    queryFn: async () => {
      const res = await fetch(`/api/user/dashboard?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (!data.success) throw new Error("Failed to load dashboard");
      return data.dashboard;
    },
    enabled: Boolean(uid),
  });
  const dashboard = dashboardQuery.data;
  const walletBalance = Number(dashboard?.availableBalance || 0);
  const userDollarRate = dashboard?.dollarRate || null;
  const effectiveRate = userDollarRate || defaultDollarRate;

  // Real health state, sourced from the existing advertising accounts API.
  const advertisingAccountsQuery = useQuery({
    queryKey: ["user", "advertising-accounts", uid],
    queryFn: async () => {
      const res = await authFetch("/api/advertising/accounts", {}, user);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) throw new Error(data.message || "Failed to load account health");
      return data.accounts || [];
    },
    enabled: Boolean(uid),
    staleTime: 60000,
  });
  const healthById = useMemo(() => {
    const map = {};
    for (const a of advertisingAccountsQuery.data || []) {
      const id = String(a?.metaAccountId || "").replace(/^act_/i, "").replace(/\D/g, "");
      if (id) map[id] = a.health || null;
    }
    return map;
  }, [advertisingAccountsQuery.data]);

  // Current/previous month spend comes from the real Meta insights
  // aggregation behind the advertising overview endpoint, never from a
  // hardcoded value.
  const monthlySpendQuery = useQuery({
    queryKey: ["user", "monthly-spend", uid],
    queryFn: async () => {
      const [currentRes, previousRes] = await Promise.all([
        authFetch("/api/advertising/overview?range=this_month", {}, user),
        authFetch("/api/advertising/overview?range=last_month", {}, user),
      ]);
      const [current, previous] = await Promise.all([
        currentRes.json().catch(() => ({})),
        previousRes.json().catch(() => ({})),
      ]);
      const map = {};
      const collect = (payload, key) => {
        if (!payload?.success || !Array.isArray(payload.accounts)) return;
        for (const a of payload.accounts) {
          const id = String(a?.metaAccountId || "").replace(/^act_/i, "").replace(/\D/g, "");
          if (!id) continue;
          map[id] ||= {};
          map[id][key] = a.spend == null ? null : Number(a.spend);
        }
      };
      collect(current, "current");
      collect(previous, "previous");
      return map;
    },
    enabled: Boolean(uid),
    staleTime: 60000,
  });
  const spendById = monthlySpendQuery.data || {};
  const monthLabels = useMemo(() => {
    const format = new Intl.DateTimeFormat("en-US", { month: "short" });
    const today = new Date();
    const prev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    return {
      current: format.format(today),
      previous: format.format(prev),
      previousLabel: `${format.format(prev)} - ${prev.getFullYear()}`,
    };
  }, []);

  const { syncing: metaSyncing, syncError: metaSyncError } = useAdAccountRealtime({
    uid,
    queryClient,
    queryKey: ["user", "ad-accounts", uid],
  });

  useSSE({
    uid,
    onEvent: (type) => {
      if (type === "balance") {
        queryClient.invalidateQueries({ queryKey: ["user", "dashboard", uid] });
      }
    },
  });

  let error = "";
  if (adAccountsQuery.isError) error = adAccountsQuery.error.message;

  const formatMoney = (val) => {
    const n = Number(val || 0);
    if (!Number.isFinite(n)) return "0.00";
    return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const getStatusBadge = (status, metaStatusLabel) => {
    const label = metaStatusLabel || (status === "active" ? "Active" : status === "disabled" ? "Disabled" : "Paused");
    const isActive = status === "active";
    const isDisabled = status === "disabled";
    return (
      <span className={`px-2.5 py-0.5 text-xs font-medium rounded-full ${isActive ? "bg-emerald-50 text-emerald-700" : isDisabled ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
        {label}
      </span>
    );
  };

  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    const handleClick = (e) => {
      if (!e.target.closest('[data-menu]')) close();
    };
    document.addEventListener("click", handleClick);
    // The menu is portalled to <body> so it escapes the table's overflow;
    // keep it anchored to the trigger while the page or table scrolls.
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("click", handleClick);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [openMenuId]);

  const totalBudget = adAccounts.reduce((s, a) => s + Number(a.metaSpendCap || a.spendCap || 0), 0);
  const totalSpent = adAccounts.reduce((s, a) => {
    const spent = a.metaStatus != null ? Number(a.metaAmountSpent || 0) : Number(a.spent || 0);
    return s + spent;
  }, 0);

  const openTopUp = (account) => {
    setTopUpModal(account);
    setTopUpAmount("");
    setTopUpError("");
    setTopUpKey(typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  };

  const handleTopUp = async () => {
    if (topUpLoading) return;
    const displayAmount = Number(topUpAmount);
    if (!displayAmount || displayAmount <= 0) {
      setTopUpError(isGlobal ? "Enter a valid positive USDT amount" : "Enter a valid positive amount");
      return;
    }
    const amount = isGlobal ? usdtToUsd(displayAmount, usdtRate) : displayAmount;
    if (!amount || amount <= 0) {
      setTopUpError(isGlobal ? "Enter a valid positive USDT amount" : "Enter a valid positive amount");
      return;
    }
    if (amount > walletBalance) {
      setTopUpError(
        isGlobal
          ? `Insufficient balance. Wallet: ${formatAmount(usdToUsdt(walletBalance, usdtRate))} USDT (≈ ${formatUsd(walletBalance)} USD)`
          : `Insufficient balance. Wallet: $${formatMoney(walletBalance)}`
      );
      return;
    }
    setTopUpLoading(true);
    setTopUpError("");
    try {
      const res = await authFetch("/api/user/ad-accounts/top-up", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: user.uid, accountId: topUpModal._id, amount, idempotencyKey: topUpKey }),
      }, user);
      const data = await res.json();
      if (data.success) {
        setTopUpModal(null);
        queryClient.invalidateQueries({ queryKey: ["user", "ad-accounts", uid] });
        queryClient.invalidateQueries({ queryKey: ["user", "dashboard", uid] });
      } else {
        setTopUpError(data.message || "Top-up failed");
      }
    } catch (err) {
      setTopUpError(err.message || "Top-up failed");
    } finally {
      setTopUpLoading(false);
    }
  };

  const openHistory = async (account) => {
    setHistoryModal(account);
    setHistoryPage(1);
    setHistoryLoading(true);
    setHistoryData([]);
    try {
      const res = await authFetch(`/api/user/ad-accounts/history?accountId=${account._id}`, {}, user);
      const data = await res.json();
      if (data.success) {
        setHistoryData(data.history || []);
      }
    } catch {
    } finally {
      setHistoryLoading(false);
    }
  };

  const closeMenu = () => setOpenMenuId(null);

  // Open the existing Campaign Management page pre-filtered to this exact ad
  // account. Only the Meta account ID is passed; the campaign API re-verifies
  // that the account belongs to the signed-in customer before calling Meta.
  const openCampaigns = (account) => {
    closeMenu();
    const metaAccountId = String(account?.metaAccountId || account?.accountId || "").trim();
    // Meta campaign endpoints need a numeric ad account id, and the campaigns
    // page selector matches the `act_` value returned by /api/advertising/accounts.
    const digits = metaAccountId.replace(/^act_/i, "").replace(/\D/g, "");
    if (!digits) {
      Swal.fire({
        icon: "warning",
        title: "No Meta ad account ID",
        text: "This ad account has no Meta account ID, so its campaigns cannot be loaded.",
      });
      return;
    }
    router.push(`/user-dashboard/advertising/campaigns?accountId=${encodeURIComponent(`act_${digits}`)}`);
  };

  const toggleMenu = (event, account) => {
    if (openMenuId === account._id) {
      closeMenu();
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    let top = rect.bottom + 6;
    if (top + MENU_HEIGHT > window.innerHeight) {
      top = Math.max(8, rect.top - MENU_HEIGHT - 6);
    }
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
    setMenuPos({ top, left });
    setOpenMenuId(account._id);
  };

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["user", "ad-accounts", uid] }),
        queryClient.invalidateQueries({ queryKey: ["user", "dashboard", uid] }),
        queryClient.invalidateQueries({ queryKey: ["user", "advertising-accounts", uid] }),
        queryClient.invalidateQueries({ queryKey: ["user", "monthly-spend", uid] }),
      ]);
      setLastRefreshedAt(new Date());
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Account data updated",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch {
      Swal.fire("Refresh failed", "Could not fetch the latest account data.", "error");
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefresh = async (account) => {
    try {
      const res = await authFetch("/api/user/ad-accounts/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: user.uid, accountId: account._id }),
      }, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Refresh failed");
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Refresh from Meta queued",
        timer: 2000,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Refresh failed", err.message || "Something went wrong.", "error");
    }
  };

  const handleRename = async (account) => {
    const currentName = account.displayName || account.metaAccountName || account.name || "";
    const { isConfirmed, value } = await Swal.fire({
      title: "Rename ad account",
      input: "text",
      inputValue: currentName,
      inputPlaceholder: "Enter a new name",
      showCancelButton: true,
      confirmButtonText: "Save",
      confirmButtonColor: "#ea580c",
      inputValidator: (v) => (!v || !v.trim() ? "Please enter a name." : null),
    });
    if (!isConfirmed) return;

    const name = String(value).trim();
    try {
      const res = await authFetch("/api/user/ad-accounts/rename", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: user.uid, accountId: account._id, name }),
      }, user);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Rename failed");
      queryClient.setQueryData(["user", "ad-accounts", uid], (old) =>
        Array.isArray(old)
          ? old.map((a) => (a._id === account._id ? { ...a, name, metaAccountName: name, displayName: name } : a))
          : old
      );
      queryClient.invalidateQueries({ queryKey: ["user", "ad-accounts", uid] });
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Ad account renamed",
        timer: 2000,
        showConfirmButton: false,
      });
    } catch (err) {
      Swal.fire("Rename failed", err.message || "Something went wrong.", "error");
    }
  };

  if (authLoading) return <div className="py-10 text-slate-600 font-medium">Loading ad accounts...</div>;

  if (isLoading) {
    return (
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <div className="animate-pulse">
          <div className="h-3 w-24 bg-slate-200 rounded" />
          <div className="h-7 w-44 bg-slate-200 rounded mt-2" />
          <div className="h-4 w-60 max-w-full bg-slate-200 rounded mt-2" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 sm:p-4 lg:p-6 shadow-sm animate-pulse">
              <div className="flex items-center justify-between gap-2">
                <div className="h-2.5 sm:h-3 w-16 sm:w-24 bg-slate-200 rounded" />
                <div className="h-7 w-7 sm:h-9 sm:w-9 bg-slate-200 rounded-lg shrink-0" />
              </div>
              <div className="h-6 sm:h-8 w-20 sm:w-28 bg-slate-200 rounded mt-2.5 sm:mt-4" />
              <div className="h-3.5 sm:h-4 w-16 sm:w-20 bg-slate-200 rounded mt-2.5 sm:mt-4" />
            </div>
          ))}
        </div>
        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm animate-pulse">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="h-5 w-32 bg-slate-200 rounded" />
            <div className="h-9 w-48 max-w-full bg-slate-200 rounded-xl" />
          </div>
          <div className="space-y-3.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 sm:gap-4">
                <div className="h-4 w-1/3 sm:w-1/4 bg-slate-200 rounded" />
                <div className="h-4 w-1/4 sm:w-1/6 bg-slate-200 rounded" />
                <div className="h-5 w-14 bg-slate-200 rounded-full" />
                <div className="hidden sm:block h-4 w-20 bg-slate-200 rounded" />
                <div className="h-8 w-20 sm:w-24 bg-slate-200 rounded-lg ml-auto" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const menuAccount = adAccounts.find((a) => a._id === openMenuId) || null;
  const historyTotalPages = Math.max(1, Math.ceil(historyData.length / HISTORY_PAGE_SIZE));
  const safeHistoryPage = Math.min(Math.max(1, historyPage), historyTotalPages);
  const historyStart = (safeHistoryPage - 1) * HISTORY_PAGE_SIZE;
  const pagedHistoryData = historyData.slice(historyStart, historyStart + HISTORY_PAGE_SIZE);

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <div>
        <p className="text-xs sm:text-sm text-slate-500 font-medium uppercase tracking-wider">Ad Accounts</p>
        <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">Your Ad Accounts</h1>
        {metaSyncing && <p className="text-xs text-blue-600 mt-1.5">Syncing the latest Meta account data...</p>}
        {!metaSyncing && metaSyncError && <p className="text-xs text-amber-700 mt-1.5">Meta sync could not complete. Showing the last successful sync.</p>}
        <p className="text-xs sm:text-sm text-slate-600 mt-1">Manage and top up your Meta ad accounts.</p>
      </div>
      {error && <div className="bg-red-50 text-red-600 px-3.5 py-2.5 rounded-xl border border-red-200 text-xs sm:text-sm">{error}</div>}

      {/* Compact 2-column cards on mobile, 4 columns on desktop */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5">
        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 sm:p-4 lg:p-6 shadow-sm flex flex-col justify-between transition-all duration-200 hover:border-slate-300 hover:shadow-md">
          <div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider leading-tight">Wallet Balance</span>
              <span className="p-1.5 sm:p-2 bg-blue-50 rounded-lg text-blue-600 shrink-0">
                <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>
              </span>
            </div>
            <div className="text-lg sm:text-2xl lg:text-3xl font-bold text-slate-900 mt-2 sm:mt-3.5 tabular-nums break-words">
              {isGlobal ? `${formatAmount(usdToUsdt(walletBalance, usdtRate))} USDT` : `$${formatMoney(walletBalance)}`}
            </div>
            {isGlobal ? (
              <div className="mt-0.5 text-[10px] sm:text-xs text-slate-500 tabular-nums">≈ {formatUsd(walletBalance)} USD</div>
            ) : null}
          </div>
          <div className="mt-2.5 sm:mt-4 text-[10px] sm:text-xs font-medium text-blue-600 bg-blue-50/50 py-1 sm:py-1.5 px-2 sm:px-3 rounded-md w-max max-w-full truncate">
            {isGlobal ? `Available · ${conversionLabel}` : "Available for top-up"}
          </div>
        </div>

        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 sm:p-4 lg:p-6 shadow-sm flex flex-col justify-between transition-all duration-200 hover:border-slate-300 hover:shadow-md">
          <div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider leading-tight">Total Accounts</span>
              <span className="p-1.5 sm:p-2 bg-purple-50 rounded-lg text-purple-600 shrink-0">
                <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 7v10c0 2.21 3.58 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.58 4 8 4s8-1.79 8-4M4 7c0-2.21 3.58-4 8-4s8 1.79 8 4m0 5c0 2.21-3.58 4-8 4s-8-1.79-8-4" /></svg>
              </span>
            </div>
            <div className="text-lg sm:text-2xl lg:text-3xl font-bold text-slate-900 mt-2 sm:mt-3.5 tabular-nums">{adAccounts.length} <span className="text-xs sm:text-base lg:text-lg text-slate-400 font-normal">Accounts</span></div>
          </div>
          <div className="mt-2.5 sm:mt-4 text-[10px] sm:text-xs font-medium text-purple-600 bg-purple-50/50 py-1 sm:py-1.5 px-2 sm:px-3 rounded-md w-max max-w-full truncate">{adAccounts.filter(a => a.status === "active").length} Active</div>
        </div>

        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 sm:p-4 lg:p-6 shadow-sm flex flex-col justify-between transition-all duration-200 hover:border-slate-300 hover:shadow-md">
          <div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-semibold text-slate-400 uppercase tracking-wider leading-tight">Remaining Balance</span>
              <span className="p-1.5 sm:p-2 bg-emerald-50 rounded-lg text-emerald-600 shrink-0">
                <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              </span>
            </div>
            <div className="text-lg sm:text-2xl lg:text-3xl font-bold text-slate-900 mt-2 sm:mt-3.5 tabular-nums break-words">${formatMoney(totalBudget - totalSpent)}</div>
          </div>
          {/* <div className="mt-4 text-xs font-medium text-emerald-600 bg-emerald-50/50 py-1.5 px-3 rounded-md w-max">${formatMoney(totalSpent)} Spent</div> */}
          <div className="mt-2.5 sm:mt-4 text-[10px] sm:text-xs font-medium text-emerald-600 bg-emerald-50/50 py-1 sm:py-1.5 px-2 sm:px-3 rounded-md w-max max-w-full truncate">Balance</div>
        </div>

        <div className="bg-white rounded-xl sm:rounded-2xl border-2 border-amber-500/30 p-3 sm:p-4 lg:p-6 shadow-sm flex flex-col justify-between relative overflow-hidden transition-all duration-200 hover:shadow-md">
          <div className="absolute top-0 right-0 w-20 h-20 sm:w-24 sm:h-24 bg-amber-500/5 rounded-full -mr-5 -mt-5"></div>
          <div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-semibold text-amber-600 uppercase tracking-wider leading-tight">
                {isGlobal ? "USDT Rate" : "Conversion Rate"}
              </span>
              <span className="p-1.5 sm:p-2 bg-amber-50 rounded-lg text-amber-600 shrink-0">
                <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              </span>
            </div>
            <div className="text-base sm:text-xl lg:text-2xl font-bold text-slate-900 mt-2 sm:mt-3.5 tabular-nums leading-snug">
              {isGlobal ? conversionLabel : `${effectiveRate} BDT = 1 USD`}
            </div>
          </div>
          <div className="mt-2.5 sm:mt-4 text-[10px] sm:text-xs font-semibold text-amber-700 bg-amber-50 py-1 sm:py-1.5 px-2 sm:px-3 rounded-md w-max max-w-full truncate">
            {isGlobal ? "Spend in USD" : `Spend In ${monthLabels.previousLabel}`}
          </div>
        </div>
      </div>

      <AdAccountTable
        accounts={adAccounts}
        loading={Boolean(isLoading || adAccountsQuery.isLoading)}
        error={error || null}
        healthById={healthById}
        spendById={spendById}
        monthLabels={monthLabels}
        onTopUp={openTopUp}
        onToggleMenu={toggleMenu}
        openMenuId={openMenuId}
        onRefreshAll={handleRefreshAll}
        refreshing={refreshing}
        lastRefreshedAt={lastRefreshedAt}
      />

      {topUpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-slate-900">Top Up</h2>
              <button onClick={() => setTopUpModal(null)} className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="space-y-4">
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-slate-500">Account</span>
                  <span className="text-slate-900 font-medium truncate ml-4">{topUpModal.name}</span>
                </div>
                <div className="flex justify-between text-sm mb-2">
                  <span className="text-slate-500">{isGlobal ? "Current Budget (USD)" : "Current Budget"}</span>
                  <span className="text-slate-900 font-medium">${formatMoney(Number(topUpModal.metaSpendCap || topUpModal.spendCap || 0))}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Wallet Balance</span>
                  {isGlobal ? (
                    <span className="text-right text-blue-600 font-semibold">
                      {formatAmount(usdToUsdt(walletBalance, usdtRate))} USDT
                      <span className="block text-[11px] font-normal text-slate-500">≈ {formatUsd(walletBalance)} USD</span>
                    </span>
                  ) : (
                    <span className="text-blue-600 font-semibold">${formatMoney(walletBalance)}</span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  {isGlobal ? "Amount (USDT)" : "Amount ($)"}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={topUpAmount}
                  onChange={(e) => setTopUpAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
                />
                {isGlobal ? (
                  <p className="mt-1.5 text-xs text-slate-500">
                    {conversionLabel} · Ad account budgets are maintained in USD.
                  </p>
                ) : null}
              </div>

              {Number(topUpAmount) > 0 && (() => {
                const displayAmt = Number(topUpAmount);
                const amt = isGlobal ? usdtToUsd(displayAmt, usdtRate) : displayAmt;
                const curBudget = Number(topUpModal.metaSpendCap || topUpModal.spendCap || 0);
                const newBudget = curBudget + amt;
                const newWallet = walletBalance - amt;
                return (
                  <div className="bg-blue-50 rounded-xl p-4 border border-blue-100 space-y-2">
                    <p className="text-xs font-semibold text-blue-600 uppercase tracking-wider mb-2">Preview</p>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600">Current Budget</span>
                      <span className="text-slate-800 font-medium">${formatMoney(curBudget)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600">{isGlobal ? "Top-Up Amount (USDT)" : "Top-Up Amount"}</span>
                      {isGlobal ? (
                        <span className="text-right text-emerald-600 font-semibold">
                          +{formatAmount(displayAmt)} USDT
                          <span className="block text-[11px] font-normal text-slate-500">≈ +{formatUsd(amt)} USD</span>
                        </span>
                      ) : (
                        <span className="text-emerald-600 font-semibold">+${formatMoney(amt)}</span>
                      )}
                    </div>
                    {isGlobal ? (
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-600">Budget Credit (USD)</span>
                        <span className="text-slate-800 font-medium">+${formatMoney(amt)}</span>
                      </div>
                    ) : null}
                    <div className="flex justify-between text-sm border-t border-blue-200 pt-2">
                      <span className="text-slate-800 font-semibold">New Budget</span>
                      <span className="text-slate-900 font-bold">${formatMoney(newBudget)}</span>
                    </div>
                    {isGlobal ? (
                      <div className="flex justify-between text-sm border-t border-blue-200 pt-2">
                        <span className="text-slate-600">Remaining Wallet</span>
                        <span className={newWallet >= 0 ? "text-blue-600 font-semibold" : "text-red-600 font-semibold"}>
                          {formatAmount(usdToUsdt(newWallet, usdtRate))} USDT
                        </span>
                      </div>
                    ) : null}
                    {/* <div className="flex justify-between text-sm border-t border-blue-200 pt-2">
                      <span className="text-slate-600">Wallet Balance</span>
                      <span className="text-slate-800 font-medium">${formatMoney(walletBalance)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-600">After Top-Up</span>
                      <span className={newWallet >= 0 ? "text-blue-600 font-semibold" : "text-red-600 font-semibold"}>${formatMoney(newWallet)}</span>
                    </div> */}
                  </div>
                );
              })()}

              {topUpError && <p className="text-red-600 text-sm bg-red-50 rounded-lg px-3 py-2 border border-red-200">{topUpError}</p>}

              <div className="flex items-center gap-3 pt-2">
                <button
                  onClick={() => setTopUpModal(null)}
                  className="flex-1 px-4 py-2.5 border border-slate-200 text-slate-700 text-sm font-medium rounded-xl hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  onClick={handleTopUp}
                  disabled={topUpLoading}
                  className="flex-1 px-4 py-2.5 bg-gradient-to-r from-orange-600 to-rose-600 text-white text-sm font-semibold rounded-xl hover:from-orange-700 hover:to-rose-700 transition disabled:opacity-50 shadow-sm"
                >
                  {topUpLoading ? "Processing..." : "Confirm Top Up"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {historyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 shrink-0">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">Transaction History</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">{historyModal.name}</p>
              </div>
              <button onClick={() => setHistoryModal(null)} aria-label="Close" className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {historyLoading ? (
                <p className="text-slate-500 text-center py-8 text-sm">Loading history...</p>
              ) : historyData.length === 0 ? (
                <p className="text-slate-400 text-center py-8 text-sm">No top-up history found</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        <th className="pb-3 pr-4">Previous Budget</th>
                        <th className="pb-3 pr-4">Top-Up Amount</th>
                        <th className="pb-3 pr-4">New Budget</th>
                        <th className="pb-3 pr-4">Date &amp; Time</th>
                        <th className="pb-3 pr-4">Transaction ID</th>
                        <th className="pb-3 pr-4">Status</th>
                        <th className="pb-3">Performed By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs sm:text-sm text-slate-700">
                      {pagedHistoryData.map((h) => (
                        <tr key={h._id}>
                          <td className="py-3 pr-4 tabular-nums whitespace-nowrap">${formatMoney(h.previousBudget)}</td>
                          <td className="py-3 pr-4 text-emerald-600 font-medium tabular-nums whitespace-nowrap">+${formatMoney(h.topUpAmount)}</td>
                          <td className="py-3 pr-4 font-medium tabular-nums whitespace-nowrap">${formatMoney(h.newBudget)}</td>
                          <td className="py-3 pr-4 text-xs text-slate-500 whitespace-nowrap">{formatDateTime(h.date)}</td>
                          <td className="py-3 pr-4 text-xs font-mono text-slate-400 whitespace-nowrap">{String(h.transactionId).slice(-8)}</td>
                          <td className="py-3 pr-4 whitespace-nowrap">
                            <span className="px-2 py-0.5 text-xs font-medium bg-emerald-50 text-emerald-700 rounded-full">Success</span>
                          </td>
                          <td className="py-3 text-xs text-slate-500">{h.performedBy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="px-4 py-3 sm:px-6 sm:py-4 border-t border-slate-200 shrink-0 flex flex-wrap items-center justify-between gap-3">
              {!historyLoading && historyData.length > 0 ? (
                <div className="flex items-center gap-3 text-xs text-slate-500 tabular-nums">
                  <span>
                    Showing {historyStart + 1}–{Math.min(historyStart + HISTORY_PAGE_SIZE, historyData.length)} of {historyData.length}
                  </span>
                  {historyTotalPages > 1 ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeHistoryPage <= 1}
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        Prev
                      </button>
                      <span className="font-semibold text-slate-700">
                        {safeHistoryPage} / {historyTotalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeHistoryPage >= historyTotalPages}
                        onClick={() => setHistoryPage((p) => Math.min(historyTotalPages, p + 1))}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        Next
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : <span />}
              <button
                onClick={() => setHistoryModal(null)}
                className="px-4 py-2 border border-slate-200 text-slate-700 text-sm font-medium rounded-xl hover:bg-slate-50 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {openMenuId && menuAccount && createPortal(
        <div
          data-menu
          role="menu"
          aria-label="Ad account actions"
          className="fixed z-[60] w-56 max-w-[calc(100vw-1rem)] rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl"
          style={{ top: menuPos.top, left: menuPos.left }}
        >
          <MenuItem
            icon={Eye}
            iconClassName="text-sky-500"
            onClick={() => { closeMenu(); setDetailsModal(menuAccount); }}
          >
            View Details
          </MenuItem>
          <MenuItem
            icon={Megaphone}
            iconClassName="text-purple-600"
            onClick={() => openCampaigns(menuAccount)}
          >
            Campaigns
          </MenuItem>
          <MenuItem
            icon={History}
            iconClassName="text-amber-500"
            onClick={() => { closeMenu(); openHistory(menuAccount); }}
          >
            Top-up history
          </MenuItem>

          <div className="my-1 border-t border-slate-100" role="separator" />

          <MenuItem
            icon={RefreshCw}
            iconClassName="text-blue-500"
            onClick={() => { closeMenu(); handleRefresh(menuAccount); }}
          >
            Refresh from Meta
          </MenuItem>

          <div className="my-1 border-t border-slate-100" role="separator" />

          <MenuItem
            icon={Link2}
            iconClassName="text-sky-500"
            onClick={() => { closeMenu(); setBmAccessModal(menuAccount); }}
          >
            BM access
          </MenuItem>
          {/* <MenuItem
            icon={Pencil}
            iconClassName="text-slate-500"
            onClick={() => { closeMenu(); handleRename(menuAccount); }}
          >
            Rename
          </MenuItem> */}
          <MenuItem
            icon={CircleHelp}
            iconClassName="text-slate-600"
            onClick={() => { closeMenu(); setTicketModal(menuAccount); }}
          >
            Support ticket
          </MenuItem>
        </div>,
        document.body
      )}

      {detailsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">Ad Account Details</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">{detailsModal.displayName || detailsModal.metaAccountName || detailsModal.name}</p>
              </div>
              <button
                onClick={() => setDetailsModal(null)}
                aria-label="Close"
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-6">
              <div className="flex items-center gap-2 mb-5">
                <span className="text-sm text-slate-500">Meta status</span>
                {getStatusBadge(detailsModal.status, detailsModal.metaStatusLabel)}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                <DetailRow label="Meta Account ID" value={detailsModal.metaAccountId || detailsModal.accountId || "—"} mono className="break-all" />
                <DetailRow label="Currency" value={detailsModal.currency || "USD"} />
                <DetailRow
                  label="Remaining balance"
                  value={detailsModal.remainingBalance == null ? "N/A" : `${detailsModal.currency || "USD"} $${formatMoney(detailsModal.remainingBalance)}`}
                  className="font-semibold"
                />
                <DetailRow label="Spend cap" value={`$${formatMoney(detailsModal.metaSpendCap ?? detailsModal.spendCap ?? 0)}`} />
                <DetailRow label="Amount spent" value={`$${formatMoney(detailsModal.metaAmountSpent ?? detailsModal.spent ?? 0)}`} />
                <DetailRow label="Meta balance" value={detailsModal.metaBalance == null ? "N/A" : `$${formatMoney(detailsModal.metaBalance)}`} />
                <DetailRow label="Prepaid balance" value={detailsModal.prepaidBalance == null ? "N/A" : `$${formatMoney(detailsModal.prepaidBalance)}`} />
                <DetailRow label="Last refreshed" value={detailsModal.lastSyncedAt ? formatDateTime(detailsModal.lastSyncedAt) : "—"} />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 shrink-0 flex justify-end">
              <button
                onClick={() => setDetailsModal(null)}
                className="px-4 py-2 border border-slate-200 text-slate-700 text-sm font-medium rounded-xl hover:bg-slate-50 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <NewTicketModal
        open={Boolean(ticketModal)}
        onClose={() => setTicketModal(null)}
        user={user}
        adAccounts={adAccounts}
        initialAccountId={ticketModal?._id || null}
      />

      <BMAccessModal
        open={Boolean(bmAccessModal)}
        onClose={() => setBmAccessModal(null)}
        user={user}
        adAccounts={adAccounts}
        initialAccountId={bmAccessModal?._id || null}
      />
    </div>
  );
}
