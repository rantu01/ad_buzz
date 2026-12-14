import { acquireSyncLock, releaseSyncLock, fetchSingleAdAccountFromMeta } from "./metaApiService";
import { roundCurrency2 } from "./accountMath";

const TOPUP_LOCK_TTL_SECONDS = 30;

export async function withTopUpLock(accountKey, fn) {
  const lockName = `topup:${String(accountKey || "unknown")}`;
  const acquired = await acquireSyncLock(lockName, TOPUP_LOCK_TTL_SECONDS);
  if (!acquired) {
    const err = new Error("A top-up is already in progress for this ad account. Please wait a moment and try again.");
    err.status = 409;
    err.code = "TOPUP_IN_PROGRESS";
    throw err;
  }
  try {
    return await fn();
  } finally {
    await releaseSyncLock(lockName).catch(() => {});
  }
}

export async function findIdempotentTopUp(db, idempotencyKey, accountId) {
  const key = typeof idempotencyKey === "string" ? idempotencyKey.trim() : "";
  if (!key) return null;
  return db.collection("balanceLogs").findOne({
    type: "ad_account_topup",
    "metadata.idempotencyKey": key,
    ...(accountId ? { "metadata.accountId": String(accountId) } : {}),
  });
}

/**
 * Resolve the current spend cap from Meta before computing an additive top-up.
 * Prevents stale cached values from overwriting recent spend-cap changes made
 * in Meta Business Manager or by concurrent top-ups.
 */
export async function resolveLiveSpendCapDollars(account, cachedMetaAccount) {
  if (!account?.metaAccountId) {
    return roundCurrency2(Number(account?.spendCap || 0));
  }
  const liveMeta = await fetchSingleAdAccountFromMeta(account.metaAccountId);
  if (typeof liveMeta?.spendCap === "number" && Number.isFinite(liveMeta.spendCap)) {
    return roundCurrency2(liveMeta.spendCap);
  }
  const metaBudgetDollars = Number(cachedMetaAccount?.spendCap || 0);
  const localBudgetDollars = Number(account.spendCap || 0);
  return roundCurrency2(metaBudgetDollars > 0 ? metaBudgetDollars : localBudgetDollars);
}
