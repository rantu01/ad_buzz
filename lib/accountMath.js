// Shared account-math helpers (single source of truth for dashboard figures).
//
// Remaining Balance keeps its existing business meaning everywhere:
//   Remaining Balance = Meta spend_cap − Meta amount_spent
// in major currency units (dollars). Meta's top-level `balance` is a
// different billing concept (amount due) and must NOT be used here.

export function computeRemainingBalance(spendCap, amountSpent) {
  if (typeof spendCap !== "number" || typeof amountSpent !== "number") return null;
  if (!Number.isFinite(spendCap) || !Number.isFinite(amountSpent)) return null;
  return spendCap - amountSpent;
}

export function roundCurrency2(amount) {
  const n = Number.parseFloat(amount);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// Meta account-level spend_cap uses standard currency units, unlike campaign budgets.
export function dollarsToMetaAccountSpendCap(amount) {
  const rounded = roundCurrency2(amount);
  return rounded > 0 ? rounded : 0;
}

export function remainingBalanceSource(remainingBalance) {
  return remainingBalance == null ? "unavailable" : "meta";
}
