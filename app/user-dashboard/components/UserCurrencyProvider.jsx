"use client";

import { createContext, useContext, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import {
  CUSTOMER_TYPE_BDT,
  formatAmount,
  formatConversionLabel,
  formatUsd,
  formatUsdt,
  getAccountCurrency,
  getCustomerTypeMeta,
  getUsdtRateFromSettings,
  isGlobalClient,
  normalizeCustomerType,
  round2,
  usdToUsdt,
  usdtToUsd,
} from "@/lib/currency";

const UserCurrencyContext = createContext(null);

function buildFallbackValue() {
  const customerType = CUSTOMER_TYPE_BDT;
  return {
    dashboard: null,
    isLoading: false,
    customerType,
    isGlobal: false,
    accountCurrency: getAccountCurrency(customerType),
    customerTypeMeta: getCustomerTypeMeta(customerType),
    usdtRate: 1,
    conversionLabel: formatConversionLabel(1),
    availableBalanceUSD: 0,
    availableBalanceUSDT: 0,
    toDisplayAmount: (usd) => round2(usd),
    toUsdAmount: (display) => round2(display),
    formatMoney: (val) => formatAmount(val),
    formatDisplayAmount: (usd) => formatAmount(usd),
    formatDisplayWithUnit: (usd) => formatUsd(usd),
    formatUsdEquivalent: (usd) => formatUsd(usd),
    refetch: () => {},
  };
}

export function useUserCurrency() {
  const context = useContext(UserCurrencyContext);
  if (context) return context;
  return buildFallbackValue();
}

export default function UserCurrencyProvider({ children }) {
  const { user } = useAuth();
  const settings = useSettings();
  const uid = user?.uid;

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

  const dashboard = dashboardQuery.data || null;
  const settingsUsdtRate = settings?.usdtRate;
  const dashboardUsdtRate = dashboard?.usdtRate;

  const value = useMemo(() => {
    const customerType = normalizeCustomerType(dashboard?.customerType);
    const isGlobal = isGlobalClient(customerType);
    const customerTypeMeta = getCustomerTypeMeta(customerType);
    const usdtRate = getUsdtRateFromSettings({
      usdtRate: settingsUsdtRate ?? dashboardUsdtRate,
    });
    const availableBalanceUSD = Number(dashboard?.availableBalance || 0);
    const availableBalanceUSDT = usdToUsdt(availableBalanceUSD, usdtRate);
    const toDisplayAmount = (usd) =>
      isGlobal ? usdToUsdt(Number(usd || 0), usdtRate) : round2(Number(usd || 0));
    const toUsdAmount = (display) =>
      isGlobal ? usdtToUsd(Number(display || 0), usdtRate) : round2(Number(display || 0));
    const formatMoney = (val) => {
      const n = Number(val || 0);
      if (!Number.isFinite(n)) return "0.00";
      return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };
    const formatDisplayAmount = (usd) => formatAmount(toDisplayAmount(usd));
    const formatDisplayWithUnit = (usd) =>
      isGlobal ? formatUsdt(toDisplayAmount(usd), 2) : formatUsd(Number(usd || 0));

    return {
      dashboard,
      isLoading: dashboardQuery.isLoading,
      customerType,
      isGlobal,
      accountCurrency: getAccountCurrency(customerType),
      customerTypeMeta,
      usdtRate,
      conversionLabel: formatConversionLabel(usdtRate),
      availableBalanceUSD,
      availableBalanceUSDT,
      toDisplayAmount,
      toUsdAmount,
      formatMoney,
      formatDisplayAmount,
      formatDisplayWithUnit,
      formatUsdEquivalent: (usd) => formatUsd(Number(usd || 0)),
      refetch: dashboardQuery.refetch,
    };
  }, [dashboard, dashboardQuery.isLoading, dashboardQuery.refetch, dashboardUsdtRate, settingsUsdtRate]);

  return (
    <UserCurrencyContext.Provider value={value}>{children}</UserCurrencyContext.Provider>
  );
}
