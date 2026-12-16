export function normalizeMetaAccountId(id) {
  const raw = String(id || "").trim();
  if (!raw) return "";
  if (raw.startsWith("act_")) return raw;
  const digits = raw.replace(/^act_/i, "").replace(/[^\d]/g, "");
  return digits ? `act_${digits}` : raw;
}

export function sameMetaAccountRow(row, targetMetaAccountId) {
  const target = normalizeMetaAccountId(targetMetaAccountId);
  if (!target) return false;
  const rowId = normalizeMetaAccountId(row?.metaAccountId || row?.accountId);
  return Boolean(rowId && rowId === target);
}

export function mapMetaStatusToLocal(accountStatus) {
  switch (Number(accountStatus)) {
    case 1: return "active";
    case 2: return "disabled";
    case 3:
    case 7:
    case 8:
    case 9: return "paused";
    case 100:
    case 101:
    case 202: return "disabled";
    default: return "unknown";
  }
}

export function mapMetaStatusLabel(accountStatus) {
  switch (Number(accountStatus)) {
    case 1: return "Active";
    case 2: return "Disabled";
    case 3: return "Inactive";
    case 7: return "Pending Risk Review";
    case 8: return "Pending Settlement";
    case 9: return "In Grace Period";
    case 100: return "Pending Closure";
    case 101: return "Closed";
    default: return null;
  }
}

export function mapMetaHealth(accountStatus) {
  if (accountStatus == null || !Number.isFinite(Number(accountStatus))) return null;
  switch (Number(accountStatus)) {
    case 1:
      return "healthy";
    case 3:
    case 7:
    case 8:
    case 9:
      return "warning";
    case 2:
    case 100:
    case 101:
    case 202:
      return "at-risk";
    default:
      return "warning";
  }
}

/**
 * Pure row-level patcher used by `useAdAccountRealtime` (and unit tests).
 * Mutates nothing in place and preserves exact object references (`===`)
 * for every unrelated account row so React skips unnecessary re-renders
 * while preserving pagination, search, filters, and sorting state.
 */
export function applyAdAccountRealtimeEvent(rows, type, data) {
  if (!Array.isArray(rows) || !data) return rows;

  if (type === "ad_account.updated") {
    const id = data?.adAccountId;
    const changes = data?.changes || {};
    const account = data?.account || null;
    if (!id) return rows;

    let changedAny = false;
    const next = rows.map((row) => {
      if (!sameMetaAccountRow(row, id)) return row;
      changedAny = true;
      const syncedAt = data?.syncedAt || new Date().toISOString();
      const patched = {
        ...row,
        lastSyncedAt: syncedAt,
        syncStatus: "synced",
        syncError: null,
      };

      if (account) {
        if (changes.name !== undefined || account.name) {
          patched.name = account.name ?? row.name;
          patched.metaAccountName = account.name ?? row.metaAccountName;
        }
        if (account.currency !== undefined) patched.currency = account.currency;
        if (account.disableReason !== undefined) patched.disableReason = account.disableReason;
        if (account.spendCap !== undefined) {
          patched.metaSpendCap = account.spendCap;
          patched.spendCap = account.spendCap;
        }
        if (account.amountSpent !== undefined) {
          patched.metaAmountSpent = account.amountSpent;
          patched.spent = account.amountSpent;
        }
        if (account.balance !== undefined) patched.metaBalance = account.balance;
        if (account.prepaidBalance !== undefined) {
          patched.prepaidBalance = account.prepaidBalance;
          patched.prepaidBalanceStatus =
            account.prepaidBalanceStatus || (account.prepaidBalance != null ? "available" : "unavailable");
        }
        if (account.isPrepayAccount !== undefined) patched.isPrepayAccount = account.isPrepayAccount;
        if (account.spendCap !== undefined || account.amountSpent !== undefined) {
          const cap = account.spendCap !== undefined ? account.spendCap : patched.metaSpendCap;
          const spent = account.amountSpent !== undefined ? account.amountSpent : patched.metaAmountSpent;
          patched.remainingBalance =
            typeof cap === "number" && typeof spent === "number"
              ? cap - spent
              : (patched.remainingBalance ?? null);
          patched.remainingBalanceSource = patched.remainingBalance == null ? "unavailable" : "meta";
        }
        if (account.accountStatus !== undefined) {
          patched.metaStatus = account.accountStatus;
          patched.metaStatusLabel = mapMetaStatusLabel(account.accountStatus) || row.metaStatusLabel || null;
          patched.status = mapMetaStatusToLocal(account.accountStatus);
          patched.health = account.health || mapMetaHealth(account.accountStatus) || row.health || null;
        } else if (account.health !== undefined) {
          patched.health = account.health;
        }
      } else {
        if (changes.name !== undefined) {
          patched.name = changes.name;
          patched.metaAccountName = changes.name;
        }
        if (changes.spendCap !== undefined) {
          patched.metaSpendCap = changes.spendCap;
          patched.spendCap = changes.spendCap;
        }
        if (changes.amountSpent !== undefined) {
          patched.metaAmountSpent = changes.amountSpent;
          patched.spent = changes.amountSpent;
        }
        if (changes.balance !== undefined) patched.metaBalance = changes.balance;
        if (changes.accountStatus !== undefined) {
          patched.metaStatus = changes.accountStatus;
          patched.metaStatusLabel = mapMetaStatusLabel(changes.accountStatus) || row.metaStatusLabel || null;
          patched.status = mapMetaStatusToLocal(changes.accountStatus);
          patched.health = mapMetaHealth(changes.accountStatus) || row.health || null;
        }
        if (changes.prepaidBalance !== undefined) {
          patched.prepaidBalance = changes.prepaidBalance;
          patched.prepaidBalanceStatus = changes.prepaidBalance != null ? "available" : "unavailable";
        }
        const cap = changes.spendCap !== undefined ? changes.spendCap : patched.metaSpendCap;
        const spent = changes.amountSpent !== undefined ? changes.amountSpent : patched.metaAmountSpent;
        if (typeof cap === "number" && typeof spent === "number") {
          patched.remainingBalance = cap - spent;
          patched.remainingBalanceSource = "meta";
        }
      }
      return patched;
    });

    return changedAny ? next : rows;
  }

  if (type === "ad_account.created") {
    const account = data?.account;
    if (!account) return rows;
    const id = account.metaAccountId || data?.adAccountId;
    if (rows.some((r) => sameMetaAccountRow(r, id))) return rows;
    const remainingBalance =
      typeof account.spendCap === "number" && typeof account.amountSpent === "number"
        ? account.spendCap - account.amountSpent
        : null;
    return [{
      ...account,
      _id: account.metaAccountId || `meta-${Date.now()}`,
      status: account.accountStatus != null ? mapMetaStatusToLocal(account.accountStatus) : account.status,
      metaStatus: account.accountStatus ?? null,
      metaStatusLabel: account.accountStatus != null ? mapMetaStatusLabel(account.accountStatus) : null,
      health: account.accountStatus != null ? mapMetaHealth(account.accountStatus) : null,
      metaSpendCap: account.spendCap,
      metaAmountSpent: account.amountSpent,
      spent: account.amountSpent ?? 0,
      remainingBalance,
      remainingBalanceSource: remainingBalance == null ? "unavailable" : "meta",
      lastSyncedAt: data?.syncedAt || new Date().toISOString(),
      syncStatus: "synced",
      syncError: null,
    }, ...rows];
  }

  if (type === "ad_account.deleted") {
    const id = data?.adAccountId;
    if (!id) return rows;
    const filtered = rows.filter((row) => !sameMetaAccountRow(row, id));
    return filtered.length === rows.length ? rows : filtered;
  }

  return rows;
}
