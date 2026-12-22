// Wallet permission definitions and helpers.
// Pure, client-safe — no DB dependencies.

export const WALLET_PERMISSION_DEFS = [
  {
    key: "deposit",
    label: "Allow Deposits",
    description: "Customer can submit deposit requests to add funds to their wallet.",
    default: true,
  },
  {
    key: "topUp",
    label: "Allow Ad Account Top-up",
    description: "Customer can spend wallet balance to top up ad account spend caps.",
    default: true,
  },
  {
    key: "refund",
    label: "Allow Refund Requests",
    description: "Customer can request refunds from their wallet balance.",
    default: true,
  },
  {
    key: "withdraw",
    label: "Allow Withdrawals",
    description: "Customer can withdraw funds from their wallet (future feature).",
    default: false,
  },
];

/** Normalize raw walletPermissions object to a complete boolean map with defaults. */
export function normalizeWalletPermissions(raw) {
  const result = {};
  for (const def of WALLET_PERMISSION_DEFS) {
    if (raw && typeof raw === "object" && def.key in raw) {
      result[def.key] = Boolean(raw[def.key]);
    } else {
      result[def.key] = def.default;
    }
  }
  return result;
}

/** Check if a specific wallet permission is enabled for a user. */
export function hasWalletPermission(user, key) {
  if (!user) return false;
  if (isWalletFrozen(user)) return false;
  const perms = normalizeWalletPermissions(user.walletPermissions);
  return perms[key] === true;
}

/** Check if the wallet is frozen (blocks all operations). */
export function isWalletFrozen(user) {
  if (!user) return false;
  if (user.accountStatus === "frozen") return true;
  if (user.isFrozen === true) return true;
  if (user.walletStatus === "frozen") return true;
  return false;
}

/** Get wallet status label and style. */
export function getWalletStatus(user) {
  if (isWalletFrozen(user)) {
    return { label: "Frozen", tone: "danger", dot: "bg-red-500", badge: "bg-red-50 text-red-700 border-red-200" };
  }
  return { label: "Active", tone: "success", dot: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" };
}

/** Get account currency from customer type. */
export function getAccountCurrency(customerType) {
  const ct = String(customerType || "").toLowerCase().trim();
  if (ct === "global_client") return "USDT";
  if (ct === "bdt_client") return "BDT";
  return "USD";
}