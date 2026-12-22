import clientPromise from "./mongodb";
import { initializeIndexes } from "./indexes";
import { ObjectId } from "mongodb";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";
const WALLET_PAGE_SIZE = 20;
const TX_PAGE_SIZE = 25;

async function getDb() {
  const client = await clientPromise;
  return client.db(DB_NAME);
}

async function getUsersCollection() {
  const db = await getDb();
  return db.collection("users");
}

async function getBalanceLogsCollection() {
  const db = await getDb();
  return db.collection("balanceLogs");
}

async function getAdAccountsCollection() {
  const db = await getDb();
  return db.collection("adAccounts");
}

async function getBankAccountsCollection() {
  const db = await getDb();
  return db.collection("bankAccounts");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * List wallets with filters, pagination, and aggregated stats.
 */
export async function listWallets({
  search = "",
  status = "all",
  customerType = "all",
  sort = "newest",
  page = 1,
  limit = WALLET_PAGE_SIZE,
}) {
  await initializeIndexes();

  const usersCol = await getUsersCollection();
  const balanceLogsCol = await getBalanceLogsCollection();

  const pageNum = Math.max(1, Math.floor(page));
  const limitNum = Math.min(Math.max(1, Math.floor(limit)), 100);
  const skip = (pageNum - 1) * limitNum;

  const query = {};

  if (search && search.trim()) {
    const q = escapeRegExp(search.trim());
    const regex = new RegExp(q, "i");
    query.$or = [
      { email: regex },
      { displayName: regex },
      { uid: regex },
      { customId: regex },
      { numericId: { $regex: q, $options: "i" } },
      { phoneNumber: regex },
      { groupName: regex },
    ];
  }

  if (status === "frozen") {
    query.$or = [{ accountStatus: "frozen" }, { isFrozen: true }];
  } else if (status === "active") {
    query.$nor = [{ accountStatus: "frozen" }, { isFrozen: true }];
  }

  if (customerType === "global_client") {
    query.customerType = "global_client";
  } else if (customerType === "bdt_client") {
    query.$or = [
      { customerType: "bdt_client" },
      { customerType: { $exists: false } },
      { customerType: null },
      { customerType: "" },
    ];
  }

  let sortSpec = { createdAt: -1 };
  if (sort === "balance_desc") sortSpec = { availableBalance: -1 };
  else if (sort === "balance_asc") sortSpec = { availableBalance: 1 };
  else if (sort === "name_asc") sortSpec = { displayName: 1 };

  const projection = {
    password: 0,
  };

  const [total, users] = await Promise.all([
    usersCol.countDocuments(query),
    usersCol
      .find(query)
      .project(projection)
      .sort(sortSpec)
      .skip(skip)
      .limit(limitNum)
      .toArray(),
  ]);

  // Aggregate transaction stats for the returned users
  const uids = users.map((u) => u.uid).filter(Boolean);
  let txStatsMap = new Map();

  if (uids.length > 0) {
    const stats = await balanceLogsCol
      .aggregate([
        { $match: { uid: { $in: uids } } },
        {
          $group: {
            _id: "$uid",
            txCount: { $sum: 1 },
            totalCredited: { $sum: { $cond: [{ $gt: ["$amount", 0] }, "$amount", 0] } },
            totalDebited: { $sum: { $cond: [{ $lt: ["$amount", 0] }, { $multiply: ["$amount", -1] }, 0] } },
            lastTxAt: { $max: "$createdAt" },
          },
        },
      ])
      .toArray();

    txStatsMap = new Map(stats.map((s) => [s._id, s]));
  }

  // Global summary for KPI cards (respects filters)
  const summaryAgg = await usersCol
    .aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalWallets: { $sum: 1 },
          totalBalance: { $sum: "$availableBalance" },
          totalEarned: { $sum: "$totalEarned" },
          activeCount: {
            $sum: {
              $cond: [
                { $and: [{ $ne: ["$accountStatus", "frozen"] }, { $ne: ["$isFrozen", true] }] },
                1,
                0,
              ],
            },
          },
          frozenCount: {
            $sum: {
              $cond: [
                { $or: [{ $eq: ["$accountStatus", "frozen"] }, { $eq: ["$isFrozen", true] }] },
                1,
                0,
              ],
            },
          },
        },
      },
    ])
    .toArray();

  const summary = summaryAgg[0] || {
    totalWallets: 0,
    totalBalance: 0,
    totalEarned: 0,
    activeCount: 0,
    frozenCount: 0,
  };

  // Total transaction count across all filtered users (for KPI)
  let totalTxCount = 0;
  if (uids.length > 0) {
    totalTxCount = await balanceLogsCol.countDocuments({ uid: { $in: uids } });
  }

  return {
    wallets: users.map((u) => {
      const stats = txStatsMap.get(u.uid) || { txCount: 0, totalCredited: 0, totalDebited: 0, lastTxAt: null };
      return {
        ...u,
        txCount: stats.txCount,
        totalCredited: stats.totalCredited,
        totalDebited: stats.totalDebited,
        lastTxAt: stats.lastTxAt,
      };
    }),
    total,
    page: pageNum,
    limit: limitNum,
    totalPages: Math.max(1, Math.ceil(total / limitNum)),
    summary: {
      totalWallets: summary.totalWallets,
      totalBalance: summary.totalBalance,
      totalEarned: summary.totalEarned,
      activeWallets: summary.activeCount,
      frozenWallets: summary.frozenCount,
      totalTransactions: totalTxCount,
    },
  };
}

/**
 * Get detailed wallet info for a single user.
 */
export async function getWalletDetail(uid) {
  await initializeIndexes();

  const usersCol = await getUsersCollection();
  const balanceLogsCol = await getBalanceLogsCollection();
  const adAccountsCol = await getAdAccountsCollection();
  const bankAccountsCol = await getBankAccountsCollection();

  // Support lookup by uid OR customId
  const user = await usersCol.findOne(
    { $or: [{ uid }, { customId: uid }] },
    { projection: { password: 0 } }
  );

  if (!user) return null;

  // Transaction summary by type
  const typeStats = await balanceLogsCol
    .aggregate([
      { $match: { uid: user.uid } },
      {
        $group: {
          _id: "$type",
          count: { $sum: 1 },
          total: { $sum: "$amount" },
          credited: { $sum: { $cond: [{ $gt: ["$amount", 0] }, "$amount", 0] } },
          debited: { $sum: { $cond: [{ $lt: ["$amount", 0] }, { $multiply: ["$amount", -1] }, 0] } },
        },
      },
      { $sort: { count: -1 } },
    ])
    .toArray();

  // Overall totals
  const overall = await balanceLogsCol
    .aggregate([
      { $match: { uid: user.uid } },
      {
        $group: {
          _id: null,
          txCount: { $sum: 1 },
          totalCredited: { $sum: { $cond: [{ $gt: ["$amount", 0] }, "$amount", 0] } },
          totalDebited: { $sum: { $cond: [{ $lt: ["$amount", 0] }, { $multiply: ["$amount", -1] }, 0] } },
          firstTxAt: { $min: "$createdAt" },
          lastTxAt: { $max: "$createdAt" },
        },
      },
    ])
    .toArray();

  const overallStats = overall[0] || {
    txCount: 0,
    totalCredited: 0,
    totalDebited: 0,
    firstTxAt: null,
    lastTxAt: null,
  };

  // Linked ad accounts
  const adAccounts = await adAccountsCol
    .find({ uid: user.uid })
    .project({
      _id: 1,
      name: 1,
      accountId: 1,
      metaAccountId: 1,
      currency: 1,
      spendCap: 1,
      amountSpent: 1,
      status: 1,
      balance: 1,
      syncStatus: 1,
      createdAt: 1,
    })
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();

  // Bank accounts
  const bankAccounts = await bankAccountsCol
    .find({ uid: user.uid })
    .sort({ createdAt: -1 })
    .toArray();

  // Wallet permissions
  const { normalizeWalletPermissions, isWalletFrozen } = await import("./walletConstants.js");
  const walletPermissions = normalizeWalletPermissions(user.walletPermissions);
  const frozen = isWalletFrozen(user);

  return {
    user,
    walletPermissions,
    frozen,
    overallStats,
    typeStats,
    adAccounts,
    bankAccounts,
  };
}

/**
 * Get paginated transaction history for a wallet with filters.
 */
export async function getWalletTransactions({
  uid,
  type = "all",
  direction = "all",
  startDate,
  endDate,
  search = "",
  page = 1,
  limit = TX_PAGE_SIZE,
}) {
  await initializeIndexes();

  const balanceLogsCol = await getBalanceLogsCollection();

  const pageNum = Math.max(1, Math.floor(page));
  const limitNum = Math.min(Math.max(1, Math.floor(limit)), 100);
  const skip = (pageNum - 1) * limitNum;

  const query = { uid };

  if (type && type !== "all") {
    query.type = type;
  }

  if (direction === "credit") {
    query.amount = { $gt: 0 };
  } else if (direction === "debit") {
    query.amount = { $lt: 0 };
  }

  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      query.createdAt.$lte = end;
    }
  }

  if (search && search.trim()) {
    const q = escapeRegExp(search.trim());
    const regex = new RegExp(q, "i");
    query.$or = [
      { description: regex },
      { referenceId: regex },
      { referenceType: regex },
      { "metadata.accountName": regex },
      { "metadata.accountIdentifier": regex },
    ];
  }

  const [total, logs, summaryAgg] = await Promise.all([
    balanceLogsCol.countDocuments(query),
    balanceLogsCol
      .find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limitNum)
      .toArray(),
    balanceLogsCol
      .aggregate([
        { $match: query },
        {
          $group: {
            _id: null,
            totalCredited: { $sum: { $cond: [{ $gt: ["$amount", 0] }, "$amount", 0] } },
            totalDebited: { $sum: { $cond: [{ $lt: ["$amount", 0] }, { $multiply: ["$amount", -1] }, 0] } },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
  ]);

  const summary = summaryAgg[0] || { totalCredited: 0, totalDebited: 0, count: 0 };
  summary.net = summary.totalCredited - summary.totalDebited;

  return {
    logs,
    total,
    page: pageNum,
    limit: limitNum,
    totalPages: Math.max(1, Math.ceil(total / limitNum)),
    summary,
  };
}

/**
 * Adjust wallet balance (credit, debit, or set absolute).
 * Returns updated user doc with balanceBefore/after.
 */
export async function adjustWalletBalance({
  uid,
  action,
  amount,
  reason,
  actor,
}) {
  const usersCol = await getUsersCollection();
  const balanceLogsCol = await getBalanceLogsCollection();

  const currentUser = await usersCol.findOne({ uid }, { projection: { availableBalance: 1, email: 1, customerType: 1, walletPermissions: 1, accountStatus: 1, isFrozen: 1 } });
  if (!currentUser) throw new Error("User not found");

  const { getUsdtRateFromSettings, isGlobalClient, usdToUsdt } = await import("./currency.js");
  const { getSettings } = await import("./siteSettingsModel.js");
  const { createBalanceLog } = await import("./balanceLog.js");

  const settings = await getSettings();
  const usdtRate = getUsdtRateFromSettings(settings);
  const isGlobal = isGlobalClient(currentUser.customerType);

  const balanceBefore = Number(currentUser.availableBalance || 0);
  let balanceAfter;
  let delta;

  if (action === "set") {
    const target = Number(amount);
    if (!Number.isFinite(target) || target < 0) throw new Error("Invalid balance amount");
    delta = target - balanceBefore;
    balanceAfter = target;
  } else if (action === "credit") {
    const creditAmount = Number(amount);
    if (!Number.isFinite(creditAmount) || creditAmount <= 0) throw new Error("Invalid credit amount");
    delta = creditAmount;
    balanceAfter = balanceBefore + creditAmount;
  } else if (action === "debit") {
    const debitAmount = Number(amount);
    if (!Number.isFinite(debitAmount) || debitAmount <= 0) throw new Error("Invalid debit amount");
    if (balanceBefore < debitAmount) throw new Error("Insufficient wallet balance");
    delta = -debitAmount;
    balanceAfter = balanceBefore - debitAmount;
  } else {
    throw new Error("Invalid action");
  }

  // Atomic update with version check for 'set'
  let updateResult;
  if (action === "set") {
    updateResult = await usersCol.findOneAndUpdate(
      { uid, availableBalance: balanceBefore },
      { $set: { availableBalance: balanceAfter, updatedAt: new Date() } },
      { returnDocument: "after" }
    );
    if (!updateResult) {
      const fresh = await usersCol.findOne({ uid }, { projection: { availableBalance: 1 } });
      if (!fresh || Number(fresh.availableBalance) !== balanceBefore) {
        throw new Error("Balance changed concurrently, please retry");
      }
      updateResult = await usersCol.findOneAndUpdate(
        { uid },
        { $set: { availableBalance: balanceAfter, updatedAt: new Date() } },
        { returnDocument: "after" }
      );
    }
  } else {
    updateResult = await usersCol.findOneAndUpdate(
      { uid },
      { $inc: { availableBalance: delta }, $set: { updatedAt: new Date() } },
      { returnDocument: "after" }
    );
  }

  if (!updateResult) throw new Error("Failed to update wallet balance");

  const actorName = actor?.name || actor?.email || "Admin";
  const actorRole = actor?.role || "admin";
  const actorEmail = actor?.email || "";
  const actorLabel = actorEmail ? `${actorName} (${actorEmail})` : actorName;

  // Create audit log
  const metadata = {
    adjustedBy: actor?.uid,
    callerName: actorName,
    callerRole: actorRole,
    callerEmail: actorEmail,
    reason: reason || "",
    action,
    ...(isGlobal ? { currency: "USDT", usdtRate, balanceBeforeUSD: balanceBefore, balanceAfterUSD: balanceAfter, balanceBeforeUSDT: usdToUsdt(balanceBefore, usdtRate), balanceAfterUSDT: usdToUsdt(balanceAfter, usdtRate) } : {}),
  };

  const description = isGlobal
    ? `${actorLabel} ${action === "credit" ? "credited" : action === "debit" ? "debited" : "set"} wallet balance from ${usdToUsdt(balanceBefore, usdtRate).toFixed(2)} to ${usdToUsdt(balanceAfter, usdtRate).toFixed(2)} USDT${reason ? ` — ${reason}` : ""}`
    : `${actorLabel} ${action === "credit" ? "credited" : action === "debit" ? "debited" : "set"} wallet balance from $${balanceBefore.toFixed(2)} to $${balanceAfter.toFixed(2)}${reason ? ` — ${reason}` : ""}`;

  await createBalanceLog({
    uid,
    email: currentUser.email || "",
    type: "admin",
    amount: delta,
    balanceBefore,
    balanceAfter,
    description,
    referenceId: `ADJ-${Date.now().toString(36).toUpperCase()}`,
    referenceType: "wallet_adjustment",
    metadata,
  });

  // Emit SSE for real-time balance update
  try {
    const { emitToUser } = await import("./sseManager.js");
    emitToUser(uid, "balance", { uid, availableBalance: balanceAfter, balanceBefore, balanceAfter, type: "admin", description, amount: delta });
  } catch {
    // Non-blocking
  }

  return {
    ...updateResult,
    balanceBefore,
    balanceAfter,
    delta,
  };
}

/**
 * Update wallet permissions for a user.
 */
export async function updateWalletPermissions({
  uid,
  permissions,
  actor,
}) {
  const usersCol = await getUsersCollection();
  const { WALLET_PERMISSION_DEFS } = await import("./walletConstants.js");

  // Validate and normalize
  const normalized = {};
  for (const def of WALLET_PERMISSION_DEFS) {
    normalized[def.key] = Boolean(permissions?.[def.key]);
  }

  const result = await usersCol.findOneAndUpdate(
    { uid },
    { $set: { walletPermissions: normalized, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  if (!result) throw new Error("User not found");

  // Emit SSE for real-time permissions update
  try {
    const { emitToUser } = await import("./sseManager.js");
    emitToUser(uid, "wallet:permissions", { walletPermissions: normalized });
  } catch {
    // Non-blocking
  }

  return { walletPermissions: normalized };
}

/**
 * Set wallet frozen/active status.
 */
export async function setWalletFrozen({
  uid,
  frozen,
  actor,
  reason,
}) {
  const usersCol = await getUsersCollection();
  const balanceLogsCol = await getBalanceLogsCollection();
  const { createBalanceLog } = await import("./balanceLog.js");

  // Fetch user with phone number for WhatsApp notification
  const currentUser = await usersCol.findOne(
    { uid },
    { projection: { availableBalance: 1, email: 1, accountStatus: 1, isFrozen: 1, phoneNumber: 1, displayName: 1 } }
  );
  if (!currentUser) throw new Error("User not found");

  const newStatus = frozen ? "frozen" : "active";
  const result = await usersCol.findOneAndUpdate(
    { uid },
    { $set: { accountStatus: newStatus, isFrozen: frozen, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  if (!result) throw new Error("Failed to update wallet status");

  // Create audit log
  const actorName = actor?.name || actor?.email || "Admin";
  const actorRole = actor?.role || "admin";
  const actorEmail = actor?.email || "";
  const actorLabel = actorEmail ? `${actorName} (${actorEmail})` : actorName;

  const metadata = {
    adjustedBy: actor?.uid,
    callerName: actorName,
    callerRole: actorRole,
    callerEmail: actorEmail,
    reason: reason || "",
    action: "status_change",
    previousStatus: currentUser.accountStatus || "active",
    newStatus,
  };

  await createBalanceLog({
    uid,
    email: currentUser.email || "",
    type: "admin",
    amount: 0,
    balanceBefore: Number(currentUser.availableBalance || 0),
    balanceAfter: Number(currentUser.availableBalance || 0),
    description: `${actorLabel} ${frozen ? "froze" : "unfroze"} wallet${reason ? ` — ${reason}` : ""}`,
    referenceId: `STS-${Date.now().toString(36).toUpperCase()}`,
    referenceType: "wallet_status",
    metadata,
  });

  // Emit SSE
  try {
    const { emitToUser } = await import("./sseManager.js");
    emitToUser(uid, "wallet:status", { accountStatus: newStatus, isFrozen: frozen });
  } catch {
    // Non-blocking
  }

  // Send WhatsApp notification if enabled
  try {
    const { getWhatsAppSettings } = await import("./whatsappSettingsModel.js");
    const { sendWalletFrozen, sendWalletUnfrozen } = await import("./whatsappService.js");

    const wsSettings = await getWhatsAppSettings();
    const userPhone = currentUser.phoneNumber;
    const userName = currentUser.displayName || currentUser.email || "User";
    const balance = currentUser.availableBalance || 0;

    if (wsSettings?.enabled && wsSettings.notifyOnBalanceFreeze !== false && userPhone) {
      if (frozen) {
        sendWalletFrozen(userPhone, userName, reason, balance).catch(() => {});
      } else {
        sendWalletUnfrozen(userPhone, userName, balance).catch(() => {});
      }
    }
  } catch {
    // Non-blocking - don't let WhatsApp failures affect the main operation
  }

  return { accountStatus: newStatus, isFrozen: frozen };
}