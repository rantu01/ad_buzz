// Centralized customer-type and currency helpers.
//
// Internal money values (wallet balances, deposit amounts, refund amounts,
// ad-account budgets) are always stored in USD-equivalent numbers. BDT clients
// keep the legacy behaviour; Global Clients display and enter amounts in USDT
// using the configured `usdtRate` (USD value of 1 USDT).

export const CUSTOMER_TYPE_BDT = "bdt_client";
export const CUSTOMER_TYPE_GLOBAL = "global_client";

export const CUSTOMER_TYPE_OPTIONS = [
  {
    value: CUSTOMER_TYPE_BDT,
    label: "BDT Client",
    plan: "Plan For BDT Client",
    currency: "BDT",
  },
  {
    value: CUSTOMER_TYPE_GLOBAL,
    label: "Global Client",
    plan: "Plan For USD Client",
    currency: "USDT",
  },
];

export const CUSTOMER_TYPE_GROUPS = [
  {
    plan: "Plan For BDT Client",
    options: CUSTOMER_TYPE_OPTIONS.filter((option) => option.value === CUSTOMER_TYPE_BDT),
  },
  {
    plan: "Plan For USD Client",
    options: CUSTOMER_TYPE_OPTIONS.filter((option) => option.value === CUSTOMER_TYPE_GLOBAL),
  },
];

export const DEFAULT_USDT_RATE = 1;
export const MIN_DEPOSIT_BDT = 1000;
export const MIN_DEPOSIT_USDT = 10;

export function isValidCustomerType(value) {
  return value === CUSTOMER_TYPE_BDT || value === CUSTOMER_TYPE_GLOBAL;
}

export function normalizeCustomerType(value) {
  if (typeof value !== "string") return CUSTOMER_TYPE_BDT;
  const trimmed = value.trim().toLowerCase();
  return trimmed === CUSTOMER_TYPE_GLOBAL ? CUSTOMER_TYPE_GLOBAL : CUSTOMER_TYPE_BDT;
}

export function isGlobalClient(customerType) {
  return normalizeCustomerType(customerType) === CUSTOMER_TYPE_GLOBAL;
}

export function getCustomerTypeMeta(customerType) {
  const normalized = normalizeCustomerType(customerType);
  return (
    CUSTOMER_TYPE_OPTIONS.find((option) => option.value === normalized) ||
    CUSTOMER_TYPE_OPTIONS[0]
  );
}

export function getAccountCurrency(customerType) {
  return isGlobalClient(customerType) ? "USDT" : "BDT";
}

export function parseUsdtRate(value, fallback = DEFAULT_USDT_RATE) {
  if (value === null || value === undefined || value === "") return fallback;
  const num = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(num) || num <= 0) return fallback;
  const rounded = Math.round(num * 1e6) / 1e6;
  return rounded > 0 ? rounded : fallback;
}

export function getUsdtRateFromSettings(settings, fallback = DEFAULT_USDT_RATE) {
  return parseUsdtRate(settings?.usdtRate, fallback);
}

export function validateUsdtRate(value) {
  const tooSmall = { ok: false, message: "USDT rate must be at least 0.000001." };
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) {
      return { ok: false, message: "USDT rate must be a positive number." };
    }
    const rounded = Math.round(value * 1e6) / 1e6;
    if (!(rounded > 0)) return tooSmall;
    return { ok: true, value: rounded };
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return { ok: false, message: "USDT rate is required." };
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num <= 0) {
      return { ok: false, message: "USDT rate must be a positive number." };
    }
    const rounded = Math.round(num * 1e6) / 1e6;
    if (!(rounded > 0)) return tooSmall;
    return { ok: true, value: rounded };
  }
  return { ok: false, message: "USDT rate must be a positive number." };
}

export function round2(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function usdtToUsd(amountUSDT, rate = DEFAULT_USDT_RATE) {
  const amount = Number(amountUSDT);
  if (!Number.isFinite(amount)) return 0;
  return round2(amount * parseUsdtRate(rate));
}

export function usdToUsdt(amountUSD, rate = DEFAULT_USDT_RATE) {
  const amount = Number(amountUSD);
  if (!Number.isFinite(amount)) return 0;
  return round2(amount / parseUsdtRate(rate));
}

export function formatAmount(value, digits = 2) {
  const num = Number(value);
  const safe = Number.isFinite(num) ? num : 0;
  return safe.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatUsdt(value, digits = 2) {
  return `${formatAmount(value, digits)} USDT`;
}

export function formatUsd(value, digits = 2) {
  return `$${formatAmount(value, digits)}`;
}

export function formatRate(value) {
  const rate = parseUsdtRate(value);
  return String(Number(rate.toFixed(6)));
}

export function formatConversionLabel(rate = DEFAULT_USDT_RATE) {
  return `1 USDT = ${formatRate(rate)} USD`;
}

export function formatUsdtToUsd(amountUSDT, rate = DEFAULT_USDT_RATE) {
  const usd = usdtToUsd(amountUSDT, rate);
  return `${formatUsdt(amountUSDT)} = ${formatUsd(usd)}`;
}

export function isGlobalDeposit(deposit) {
  if (!deposit) return false;
  return deposit.customerType === CUSTOMER_TYPE_GLOBAL || deposit.currency === "USDT";
}

export function getDepositDisplayAmounts(deposit, fallbackRate = DEFAULT_USDT_RATE) {
  const rawUsd = Number(deposit?.creditedUSD ?? deposit?.amount ?? 0);
  const usdAmount = round2(Number.isFinite(rawUsd) ? rawUsd : 0);

  if (isGlobalDeposit(deposit)) {
    const rate = parseUsdtRate(deposit?.usdtRate, parseUsdtRate(fallbackRate));
    const storedUsdt = Number(deposit?.amountUSDT);
    const amountUSDT =
      Number.isFinite(storedUsdt) && storedUsdt > 0
        ? round2(storedUsdt)
        : usdToUsdt(usdAmount, rate);
    return {
      isGlobal: true,
      currency: "USDT",
      amountUSDT,
      usdAmount,
      usdtRate: rate,
      amountBDT: round2(Number(deposit?.amountBDT) || 0),
    };
  }

  return {
    isGlobal: false,
    currency: "BDT",
    amountUSDT: null,
    usdAmount,
    usdtRate: null,
    amountBDT: round2(Number(deposit?.amountBDT) || 0),
  };
}

export function isCryptoWalletAccount(account) {
  return account?.type === "crypto-wallet";
}

export function getCryptoWalletAccounts(accounts) {
  if (!Array.isArray(accounts)) return [];
  return accounts.filter(isCryptoWalletAccount);
}

export function describeCryptoWalletAccount(account) {
  if (!account) return null;
  const network = account.network || account.currency || "USDT";
  return {
    id: String(account._id || account.id || account.address || account.referenceId || network),
    name: account.name || `Crypto Wallet (${network})`,
    network,
    currency: account.currency || "USDT",
    address: account.address || "",
    paymentInstructions: account.paymentInstructions || "",
    referenceId: account.referenceId || "",
    walletLogo: account.walletLogo || null,
    shortCode: account.shortCode || "",
    color: account.color || "",
  };
}
