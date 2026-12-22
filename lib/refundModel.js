import clientPromise from "./mongodb";
import { ObjectId } from "mongodb";
import { randomUUID } from "node:crypto";
import { initializeIndexes } from "./indexes";
import {
  MAX_ADMIN_NOTE_LENGTH,
  MAX_IDEMPOTENCY_KEY_LENGTH,
  MAX_REFUND_REASON_LENGTH,
  MAX_REJECTION_REASON_LENGTH,
  PENDING_REFUND_STATUSES,
  PLACEHOLDER_REFUND_REASON,
  REFUND_STATUSES,
  REFUND_STATUS_LABELS,
  REFUND_TYPE_LABELS,
  REFUND_TYPES,
  computeAvailableRefundAmount,
  escapeRegex,
  expandRefundStatusFilter,
  formatRefundRequestId,
  isPendingRefundStatus,
  normalizeRefundType,
  parseRefundAmount,
  refundReasonLabel,
  roundMoney,
  sanitizeMultilineText,
  sanitizeSingleLineText,
  toCents,
  validateRefundProof,
} from "./refundConstants";
import {
  CUSTOMER_TYPE_GLOBAL,
  getAccountCurrency,
  isGlobalDeposit,
  normalizeCustomerType,
  parseUsdtRate,
  usdToUsdt,
} from "./currency";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";
const REFUNDS_COLLECTION = "refunds";
const BALANCE_LOGS_COLLECTION = "balanceLogs";
const PROOFS_COLLECTION = "refundProofs";
const USERS_COLLECTION = "users";
const DEPOSITS_COLLECTION = "deposits";
const BANK_ACCOUNTS_COLLECTION = "bankAccounts";
const PAYMENT_METHODS_COLLECTION = "paymentMethods";

// Legacy refunds documents (from an unrelated older feature) do not have a
// string uid/status. Every query for claim documents is scoped with this so
// legacy rows are never listed, updated or treated as claims.
const CLAIM_SCOPE = { uid: { $type: "string" }, status: { $type: "string" } };
const CLAIM_STATUS_SCOPE = { status: { $type: "string" } };

const USER_REFUND_PROFILE_PROJECTION = {
  _id: 0,
  uid: 1,
  email: 1,
  displayName: 1,
  customId: 1,
  accountStatus: 1,
  availableBalance: 1,
  customerType: 1,
};

const REFUND_LOCK_TTL_MS = 60 * 1000;
const REFUND_LOCK_WAIT_ATTEMPTS = 14;
const REFUND_LOCK_RETRY_DELAY_MS = 120;
const APPROVAL_CLAIM_STALE_MS = 2 * 60 * 1000;

const ADMIN_REFUND_SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  amount_desc: { amount: -1, createdAt: -1, _id: -1 },
  amount_asc: { amount: 1, createdAt: -1, _id: -1 },
};

function domainError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  if (code) error.code = code;
  return error;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isValidObjectIdString(value) {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value);
}

function parseObjectId(value) {
  const raw = value instanceof ObjectId ? value.toHexString() : String(value || "");
  if (!isValidObjectIdString(raw)) return null;
  return new ObjectId(raw);
}

function unwrapFindOneAndUpdate(result) {
  if (!result) return null;
  if (typeof result === "object" && !("_id" in result) && "value" in result) {
    return result.value ?? null;
  }
  return result;
}

async function getDb() {
  await initializeIndexes();
  const client = await clientPromise;
  return client.db(DB_NAME);
}

// ---------------------------------------------------------------------------
// Per-user refund lock (stored in the existing syncLocks collection).
// Serializes claim creation/approval/rejection for one uid across requests.
// ---------------------------------------------------------------------------
async function acquireRefundLock(db, uid) {
  const name = `refund:${String(uid)}`;
  const ownerToken = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + REFUND_LOCK_TTL_MS);

  for (let attempt = 0; attempt < REFUND_LOCK_WAIT_ATTEMPTS; attempt++) {
    const attemptNow = new Date();
    try {
      const result = await db.collection("syncLocks").updateOne(
        {
          name,
          $or: [
            { locked: { $ne: true } },
            { expiresAt: { $lt: attemptNow } },
            { expiresAt: { $exists: false }, lockedAt: { $lt: new Date(attemptNow.getTime() - REFUND_LOCK_TTL_MS) } },
          ],
        },
        {
          $set: {
            locked: true,
            ownerToken,
            lockedAt: attemptNow,
            expiresAt: new Date(attemptNow.getTime() + REFUND_LOCK_TTL_MS),
          },
        },
        { upsert: true }
      );
      if (result.upsertedCount > 0 || result.modifiedCount > 0) {
        return { name, ownerToken };
      }
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
    if (attempt < REFUND_LOCK_WAIT_ATTEMPTS - 1) {
      await sleep(REFUND_LOCK_RETRY_DELAY_MS + attempt * 30);
    }
  }

  throw domainError(
    409,
    "Another refund operation is currently in progress for this account. Please try again in a moment.",
    "REFUND_LOCKED"
  );
}

async function releaseRefundLock(db, lock) {
  if (!lock?.name || !lock?.ownerToken) return;
  try {
    await db.collection("syncLocks").updateOne(
      { name: lock.name, ownerToken: lock.ownerToken },
      {
        $set: { locked: false },
        $unset: { ownerToken: "", lockedAt: "", expiresAt: "" },
      }
    );
  } catch {
    // Lock expiry recovers automatically if release fails.
  }
}

// ---------------------------------------------------------------------------
// Serialization helpers
// ---------------------------------------------------------------------------
function serializeProof(proof) {
  if (!proof || typeof proof !== "object" || !proof.id) return null;
  return {
    available: true,
    name: proof.name || "payment-proof",
    size: Number(proof.size || 0),
    type: proof.type || "application/octet-stream",
    uploadedAt: proof.uploadedAt || null,
    uploadedByUid: proof.uploadedByUid || null,
    uploadedByName: proof.uploadedByName || null,
  };
}

function serializeDestination(bank) {
  if (!bank || typeof bank !== "object") return null;
  const paymentMethodType =
    bank.paymentMethodType ||
    (bank.type === "crypto-wallet"
      ? "crypto-wallet"
      : bank.type === "mobile-banking"
        ? "mobile-banking"
        : "bank");
  return {
    source: bank.source || null,
    bankAccountId: bank.bankAccountId ? String(bank.bankAccountId) : null,
    bankName: bank.bankName || "",
    accountName: bank.accountName || "",
    accountNumber: bank.accountNumber || "",
    branch: bank.branch || "",
    walletName: bank.walletName || "",
    walletNo: bank.walletNo || "",
    referenceId: bank.referenceId || "",
    network: bank.network || "",
    address: bank.address || "",
    currency: bank.currency || "",
    paymentInstructions: bank.paymentInstructions || "",
    paymentMethodType,
  };
}

function serializeClaim(doc, { user = null } = {}) {
  if (!doc) return null;
  const type = doc.type === REFUND_TYPES.ONE_DEPOSIT ? REFUND_TYPES.ONE_DEPOSIT : REFUND_TYPES.WALLET_BALANCE;
  const status = typeof doc.status === "string" ? doc.status : REFUND_STATUSES.PENDING;
  const destination = serializeDestination(doc.bankDetails);
  const deposit = doc.depositDetails && typeof doc.depositDetails === "object" ? doc.depositDetails : null;
  const clientName = user?.displayName || user?.email || doc.clientName || doc.email || "Customer";
  const clientEmail = user?.email || doc.email || "";
  const clientCustomerType = normalizeCustomerType(user?.customerType || doc.customerType);
  const clientAccountCurrency = getAccountCurrency(clientCustomerType);
  const paymentMethod =
    doc.paymentMethod ||
    deposit?.paymentMethod ||
    destination?.walletName ||
    destination?.bankName ||
    null;

  return {
    _id: String(doc._id),
    requestId: doc.requestId || null,
    uid: doc.uid,
    email: clientEmail,
    clientName,
    clientEmail,
    clientCustomId: user?.customId || doc.clientCustomId || null,
    customerType: clientCustomerType,
    accountCurrency: clientAccountCurrency,
    amount: roundMoney(doc.amount),
    type,
    typeLabel: REFUND_TYPE_LABELS[type] || type,
    status,
    statusLabel: REFUND_STATUS_LABELS[status] || status,
    reason: doc.reason || "",
    reasonLabel: refundReasonLabel(doc.reason),
    bankAccountId: doc.bankAccountId ? String(doc.bankAccountId) : null,
    bankDetails: destination,
    destination,
    depositId: doc.depositId ? String(doc.depositId) : null,
    depositDetails: deposit,
    paymentMethod,
    adminNote: doc.adminNote || null,
    rejectionReason: doc.rejectionReason || null,
    proof: serializeProof(doc.proof),
    hasProof: Boolean(doc.proof && doc.proof.id),
    approverUid: doc.approverUid || null,
    approverName: doc.approverName || null,
    approverEmail: doc.approverEmail || null,
    approverRole: doc.approverRole || null,
    approvedAt: doc.approvedAt || null,
    rejectedAt: doc.rejectedAt || null,
    reviewedAt: doc.reviewedAt || null,
    createdAt: doc.createdAt || null,
    submittedAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || doc.createdAt || null,
    ...(user
      ? {
          currentWalletBalance: roundMoney(user.availableBalance ?? 0),
          clientAccountStatus: user.accountStatus || null,
        }
      : {}),
  };
}

function serializeDepositSnapshot(deposit) {
  const credited = roundMoney(deposit.creditedUSD ?? deposit.amount ?? 0);
  const snapshot = {
    depositId: String(deposit._id),
    amount: roundMoney(deposit.amount ?? 0),
    amountBDT:
      deposit.amountBDT !== null && deposit.amountBDT !== undefined && Number.isFinite(Number(deposit.amountBDT))
        ? Number(deposit.amountBDT)
        : null,
    creditedUSD:
      deposit.creditedUSD !== null && deposit.creditedUSD !== undefined && Number.isFinite(Number(deposit.creditedUSD))
        ? roundMoney(deposit.creditedUSD)
        : null,
    refundableAmount: credited,
    transactionRef: sanitizeSingleLineText(deposit.transactionRef || "", 150),
    paymentMethod: sanitizeSingleLineText(deposit.paymentMethod || "", 150),
    account: sanitizeSingleLineText(deposit.account || "", 100),
    status: deposit.status || null,
    approvedAt: deposit.approvedAt || null,
    createdAt: deposit.createdAt || null,
  };
  if (isGlobalDeposit(deposit)) {
    const rate = parseUsdtRate(deposit.usdtRate);
    const storedUsdt = Number(deposit.amountUSDT);
    snapshot.customerType = CUSTOMER_TYPE_GLOBAL;
    snapshot.currency = "USDT";
    snapshot.amountUSDT =
      Number.isFinite(storedUsdt) && storedUsdt > 0
        ? Math.round(storedUsdt * 100) / 100
        : usdToUsdt(credited, rate);
    snapshot.usdtRate = rate;
    if (deposit.network) snapshot.network = sanitizeSingleLineText(deposit.network, 100);
  }
  return snapshot;
}

async function getUsersByUids(db, uids) {
  const list = [...new Set((uids || []).filter(Boolean).map(String))];
  if (list.length === 0) return new Map();
  const docs = await db
    .collection(USERS_COLLECTION)
    .find({ uid: { $in: list } }, { projection: USER_REFUND_PROFILE_PROJECTION })
    .toArray();
  return new Map(docs.map((doc) => [String(doc.uid), doc]));
}

// ---------------------------------------------------------------------------
// Shared lookup / validation helpers
// ---------------------------------------------------------------------------
async function getPendingRefundAmount(db, uid, { excludeRefundId = null } = {}) {
  const match = {
    uid: String(uid),
    status: { $in: PENDING_REFUND_STATUSES },
  };
  if (excludeRefundId) match._id = { $ne: excludeRefundId };
  const rows = await db
    .collection(REFUNDS_COLLECTION)
    .aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $convert: { input: "$amount", to: "double", onError: 0, onNull: 0 },
            },
          },
        },
      },
    ])
    .toArray();
  return roundMoney(rows[0]?.total || 0);
}

async function resolveRefundDestination(db, uid, bankAccountId) {
  const rawId = String(bankAccountId || "").trim();
  if (!isValidObjectIdString(rawId)) {
    throw domainError(
      400,
      "Please select a valid refund destination account.",
      "REFUND_DESTINATION_INVALID"
    );
  }
  const objectId = new ObjectId(rawId);

  const personal = await db.collection(BANK_ACCOUNTS_COLLECTION).findOne({
    $or: [{ _id: objectId }, { _id: rawId }],
    uid: String(uid),
  });
  if (personal) {
    return {
      source: "bankAccount",
      bankAccountId: String(personal._id),
      bankName: sanitizeSingleLineText(personal.bankName || "", 150),
      accountName: sanitizeSingleLineText(personal.accountName || "", 150),
      accountNumber: sanitizeSingleLineText(personal.accountNumber || "", 100),
      branch: sanitizeSingleLineText(personal.branch || "", 150),
      referenceId: sanitizeSingleLineText(personal.referenceId || "", 100),
      shortCode: sanitizeSingleLineText(personal.shortCode || "", 10),
      type: "bank",
      paymentMethodType: "bank",
      walletName: "",
      walletNo: "",
    };
  }

  const method = await db.collection(PAYMENT_METHODS_COLLECTION).findOne({
    $or: [{ _id: objectId }, { _id: rawId }],
  });
  const assigned = Array.isArray(method?.assignedUids)
    ? method.assignedUids.map(String).includes(String(uid))
    : false;
  if (method && assigned) {
    if (method.type === "crypto-wallet") {
      const network = sanitizeSingleLineText(method.network || "", 100);
      const address = sanitizeSingleLineText(method.address || "", 200);
      return {
        source: "paymentMethod",
        bankAccountId: String(method._id),
        bankName: sanitizeSingleLineText(network ? `Crypto Wallet (${network})` : "Crypto Wallet", 150),
        accountName: "",
        accountNumber: address,
        branch: "",
        referenceId: sanitizeSingleLineText(method.referenceId || "", 100),
        shortCode: sanitizeSingleLineText(method.shortCode || "", 10),
        type: "crypto-wallet",
        paymentMethodType: "crypto-wallet",
        walletName: "",
        walletNo: "",
        network,
        address,
        currency: sanitizeSingleLineText(method.currency || "USDT", 20),
        paymentInstructions: sanitizeSingleLineText(method.paymentInstructions || "", 500),
      };
    }
    const isMobile = method.type === "mobile-banking";
    return {
      source: "paymentMethod",
      bankAccountId: String(method._id),
      bankName: sanitizeSingleLineText(method.bankName || method.walletName || "", 150),
      accountName: sanitizeSingleLineText(method.accountName || "", 150),
      accountNumber: sanitizeSingleLineText(method.accountNumber || method.walletNo || "", 100),
      branch: sanitizeSingleLineText(method.branch || "", 150),
      referenceId: sanitizeSingleLineText(method.referenceId || "", 100),
      shortCode: sanitizeSingleLineText(method.shortCode || "", 10),
      type: isMobile ? "mobile-banking" : "bank",
      paymentMethodType: isMobile ? "mobile-banking" : "bank",
      walletName: sanitizeSingleLineText(method.walletName || "", 150),
      walletNo: sanitizeSingleLineText(method.walletNo || "", 100),
    };
  }

  throw domainError(
    400,
    "The selected refund destination account was not found for this account.",
    "REFUND_DESTINATION_INVALID"
  );
}

async function loadEligibleDeposit(db, uid, depositId, { session = null, conflict = false } = {}) {
  const fail = (status, message, code) => {
    throw domainError(conflict ? 409 : status, message, code);
  };
  const rawId = String(depositId || "").trim();
  if (!isValidObjectIdString(rawId)) {
    fail(400, "Please select a valid deposit to refund.", "REFUND_DEPOSIT_INVALID");
  }
  const options = session ? { session } : {};
  const deposit = await db.collection(DEPOSITS_COLLECTION).findOne({ _id: new ObjectId(rawId) }, options);
  if (!deposit) {
    fail(404, "The selected deposit was not found.", "REFUND_DEPOSIT_NOT_FOUND");
  }
  if (String(deposit.uid || "") !== String(uid)) {
    fail(400, "This deposit does not belong to your account.", "REFUND_DEPOSIT_OWNERSHIP");
  }
  if (deposit.status !== "approved") {
    fail(400, "Only approved deposits can be refunded.", "REFUND_DEPOSIT_NOT_APPROVED");
  }
  const expectedAmount = roundMoney(deposit.creditedUSD ?? deposit.amount ?? 0);
  if (expectedAmount <= 0) {
    fail(400, "This deposit has no refundable amount.", "REFUND_DEPOSIT_EMPTY");
  }
  return { deposit, expectedAmount, expectedCents: toCents(expectedAmount) };
}

function buildDateFilter(dateFrom, dateTo) {
  const parseBound = (value, isEnd) => {
    if (!value) return null;
    const raw = String(value).trim();
    if (!raw) return null;
    const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
    const parsed = dayOnly && isEnd ? new Date(`${raw}T23:59:59.999Z`) : new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };
  const from = parseBound(dateFrom, false);
  const to = parseBound(dateTo, true);
  if (!from && !to) return null;
  return {
    ...(from ? { $gte: from } : {}),
    ...(to ? { $lte: to } : {}),
  };
}

function normalizePaging(page, limit, defaultLimit = 20, maxLimit = 100) {
  const hasPage = Number.isFinite(Number(page)) && Number(page) > 0;
  const hasLimit = Number.isFinite(Number(limit)) && Number(limit) > 0;
  const safePage = hasPage ? Math.max(1, Math.floor(Number(page))) : 1;
  const safeLimit = hasLimit
    ? Math.min(Math.max(1, Math.floor(Number(limit))), maxLimit)
    : defaultLimit;
  return { safePage, safeLimit };
}

function buildClaimSearchClauses(term) {
  const regex = { $regex: escapeRegex(term), $options: "i" };
  return [
    { requestId: regex },
    { email: regex },
    { clientName: regex },
    { reason: regex },
    { paymentMethod: regex },
    { "bankDetails.bankName": regex },
    { "bankDetails.accountName": regex },
    { "bankDetails.accountNumber": regex },
    { "bankDetails.walletName": regex },
    { "bankDetails.walletNo": regex },
    { "bankDetails.branch": regex },
    { "bankDetails.referenceId": regex },
    { "bankDetails.network": regex },
    { "bankDetails.address": regex },
    { "bankDetails.currency": regex },
    { "bankDetails.paymentInstructions": regex },
    { "depositDetails.transactionRef": regex },
    { "depositDetails.paymentMethod": regex },
    { "depositDetails.account": regex },
    { "depositDetails.network": regex },
  ];
}

async function nextRefundRequestId(db, session = null) {
  const options = session ? { session } : {};
  await db
    .collection("counters")
    .updateOne({ _id: "refundId" }, { $max: { seq: 100000 } }, { upsert: true, ...options });
  const result = await db
    .collection("counters")
    .findOneAndUpdate(
      { _id: "refundId" },
      { $inc: { seq: 1 } },
      { returnDocument: "after", ...options }
    );
  const counter = unwrapFindOneAndUpdate(result);
  return formatRefundRequestId(counter?.seq);
}

function normalizeApprover(approver) {
  if (!approver || !approver.uid) {
    throw domainError(401, "Authentication required.", "AUTH_REQUIRED");
  }
  return {
    uid: String(approver.uid),
    name: sanitizeSingleLineText(approver.name || approver.displayName || approver.email || "Admin", 150),
    email: sanitizeSingleLineText(approver.email || "", 200),
    role: sanitizeSingleLineText(approver.role || "", 50),
  };
}

// ---------------------------------------------------------------------------
// Client claim creation
// ---------------------------------------------------------------------------
export async function createRefundClaim({ uid, payload = {} } = {}) {
  const safeUid = String(uid || "").trim();
  if (!safeUid) throw domainError(401, "Authentication required.", "AUTH_REQUIRED");
  if (!payload || typeof payload !== "object") {
    throw domainError(400, "Invalid refund request payload.", "REFUND_PAYLOAD_INVALID");
  }

  const type = normalizeRefundType(payload.type);
  if (!type) {
    throw domainError(400, "Please select a valid refund type.", "REFUND_TYPE_INVALID");
  }

  const amountCheck = parseRefundAmount(payload.amount);
  if (!amountCheck.ok) {
    throw domainError(400, amountCheck.message, "REFUND_AMOUNT_INVALID");
  }

  const reason = sanitizeMultilineText(payload.reason, MAX_REFUND_REASON_LENGTH + 1);
  if (!reason || reason === PLACEHOLDER_REFUND_REASON) {
    throw domainError(400, "Please select or enter a reason for the refund.", "REFUND_REASON_REQUIRED");
  }
  if (reason.length > MAX_REFUND_REASON_LENGTH) {
    throw domainError(
      400,
      `Refund reason must be ${MAX_REFUND_REASON_LENGTH} characters or fewer.`,
      "REFUND_REASON_TOO_LONG"
    );
  }

  const bankAccountIdRaw =
    payload.bankAccountId !== undefined && payload.bankAccountId !== null
      ? String(payload.bankAccountId).trim()
      : "";
  const depositIdRaw =
    payload.depositId !== undefined && payload.depositId !== null
      ? String(payload.depositId).trim()
      : "";

  let idempotencyKey = null;
  if (payload.idempotencyKey !== undefined && payload.idempotencyKey !== null) {
    if (typeof payload.idempotencyKey !== "string") {
      throw domainError(400, "Invalid request key.", "REFUND_IDEMPOTENCY_INVALID");
    }
    const cleaned = sanitizeSingleLineText(payload.idempotencyKey, MAX_IDEMPOTENCY_KEY_LENGTH + 1);
    if (cleaned) {
      if (cleaned.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
        throw domainError(400, "Invalid request key.", "REFUND_IDEMPOTENCY_INVALID");
      }
      idempotencyKey = cleaned;
    }
  }

  const db = await getDb();
  const refunds = db.collection(REFUNDS_COLLECTION);

  if (idempotencyKey) {
    const existing = await refunds.findOne({ ...CLAIM_SCOPE, uid: safeUid, idempotencyKey });
    if (existing) {
      return { refund: serializeClaim(existing), replayed: true };
    }
  }

  const lock = await acquireRefundLock(db, safeUid);
  try {
    if (idempotencyKey) {
      const existing = await refunds.findOne({ ...CLAIM_SCOPE, uid: safeUid, idempotencyKey });
      if (existing) {
        return { refund: serializeClaim(existing), replayed: true };
      }
    }

    const user = await db
      .collection(USERS_COLLECTION)
      .findOne({ uid: safeUid }, { projection: USER_REFUND_PROFILE_PROJECTION });
    if (!user) {
      throw domainError(404, "Your account was not found.", "REFUND_USER_NOT_FOUND");
    }

    const walletBalance = roundMoney(user.availableBalance ?? 0);
    const pendingAmount = await getPendingRefundAmount(db, safeUid);
    const availableRefundAmount = computeAvailableRefundAmount(walletBalance, pendingAmount);

    let bankDetails = null;
    let depositDetails = null;
    let storedDepositId = null;
    let paymentMethodLabel = null;

    if (type === REFUND_TYPES.WALLET_BALANCE) {
      if (!bankAccountIdRaw) {
        throw domainError(
          400,
          "Please select a refund destination account.",
          "REFUND_DESTINATION_REQUIRED"
        );
      }
      bankDetails = await resolveRefundDestination(db, safeUid, bankAccountIdRaw);
      paymentMethodLabel = bankDetails.walletName || bankDetails.bankName || "Bank Account";
      if (amountCheck.cents > toCents(availableRefundAmount)) {
        throw domainError(
          400,
          `Refund amount exceeds your available refund amount of $${availableRefundAmount.toFixed(2)}. Available amount is your current wallet balance minus pending refund claims.`,
          "REFUND_AMOUNT_EXCEEDS_AVAILABLE"
        );
      }
    } else {
      if (!depositIdRaw) {
        throw domainError(400, "Please select a deposit to refund.", "REFUND_DEPOSIT_REQUIRED");
      }
      const loaded = await loadEligibleDeposit(db, safeUid, depositIdRaw);
      if (amountCheck.cents !== loaded.expectedCents) {
        throw domainError(
          400,
          `Refund amount for a deposit refund must be exactly $${loaded.expectedAmount.toFixed(2)}.`,
          "REFUND_AMOUNT_MISMATCH"
        );
      }
      const duplicate = await refunds.findOne({
        ...CLAIM_SCOPE,
        uid: safeUid,
        type: REFUND_TYPES.ONE_DEPOSIT,
        depositId: String(loaded.deposit._id),
        status: { $in: [...PENDING_REFUND_STATUSES, REFUND_STATUSES.APPROVED] },
      });
      if (duplicate) {
        throw domainError(
          409,
          "A refund request for this deposit already exists or has already been approved.",
          "REFUND_DEPOSIT_DUPLICATE"
        );
      }
      if (amountCheck.cents > toCents(availableRefundAmount)) {
        throw domainError(
          400,
          `This refund exceeds your available refund amount of $${availableRefundAmount.toFixed(2)}. Available amount is your current wallet balance minus pending refund claims.`,
          "REFUND_AMOUNT_EXCEEDS_AVAILABLE"
        );
      }
      depositDetails = serializeDepositSnapshot(loaded.deposit);
      storedDepositId = String(loaded.deposit._id);
      if (bankAccountIdRaw) {
        bankDetails = await resolveRefundDestination(db, safeUid, bankAccountIdRaw);
      }
      paymentMethodLabel =
        depositDetails.paymentMethod ||
        (bankDetails ? bankDetails.walletName || bankDetails.bankName : null) ||
        null;
    }

    const now = new Date();
    const requestId = await nextRefundRequestId(db);
    const doc = {
      requestId,
      uid: safeUid,
      email: user.email || "",
      clientName: user.displayName || user.email || "Customer",
      clientCustomId: user.customId || null,
      customerType: normalizeCustomerType(user.customerType),
      amount: amountCheck.amount,
      type,
      status: REFUND_STATUSES.PENDING,
      reason,
      bankAccountId: bankDetails?.bankAccountId || (bankAccountIdRaw || null),
      bankDetails,
      depositId: storedDepositId,
      depositDetails,
      paymentMethod: paymentMethodLabel,
      adminNote: null,
      rejectionReason: null,
      proof: null,
      approverUid: null,
      approverName: null,
      approverEmail: null,
      approverRole: null,
      approvedAt: null,
      rejectedAt: null,
      reviewedAt: null,
      walletBalanceAtSubmission: walletBalance,
      availableRefundAmountAtSubmission: availableRefundAmount,
      createdAt: now,
      updatedAt: now,
    };
    if (idempotencyKey) doc.idempotencyKey = idempotencyKey;

    let inserted = null;
    let attempt = 0;
    while (attempt < 2 && !inserted) {
      attempt += 1;
      try {
        const result = await refunds.insertOne(doc);
        inserted = { ...doc, _id: result.insertedId };
      } catch (error) {
        if (error?.code !== 11000) throw error;
        const keyPattern = error.keyPattern || {};
        if (idempotencyKey && (keyPattern.idempotencyKey || !keyPattern.requestId)) {
          const existing = await refunds.findOne({ ...CLAIM_SCOPE, uid: safeUid, idempotencyKey });
          if (existing) {
            return { refund: serializeClaim(existing), replayed: true };
          }
        }
        if (attempt === 1) {
          doc.requestId = await nextRefundRequestId(db);
          continue;
        }
        throw error;
      }
    }
    if (!inserted) {
      throw domainError(500, "Unable to create the refund request. Please try again.", "REFUND_CREATE_FAILED");
    }
    return { refund: serializeClaim(inserted, { user }), replayed: false };
  } finally {
    await releaseRefundLock(db, lock);
  }
}

// ---------------------------------------------------------------------------
// Client reads
// ---------------------------------------------------------------------------
export async function getUserRefundSummary(uid, { user = null } = {}) {
  const safeUid = String(uid || "").trim();
  if (!safeUid) throw domainError(401, "Authentication required.", "AUTH_REQUIRED");
  const db = await getDb();
  const [profile, rows] = await Promise.all([
    user
      ? Promise.resolve(user)
      : db
          .collection(USERS_COLLECTION)
          .findOne({ uid: safeUid }, { projection: USER_REFUND_PROFILE_PROJECTION }),
    db
      .collection(REFUNDS_COLLECTION)
      .aggregate([
        { $match: { uid: safeUid, ...CLAIM_STATUS_SCOPE } },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            amount: {
              $sum: {
                $convert: { input: "$amount", to: "double", onError: 0, onNull: 0 },
              },
            },
          },
        },
      ])
      .toArray(),
  ]);

  let pendingCount = 0;
  let pendingAmount = 0;
  let approvedCount = 0;
  let approvedAmount = 0;
  let rejectedCount = 0;
  let rejectedAmount = 0;
  let totalCount = 0;
  let totalAmount = 0;

  for (const row of rows) {
    const status = String(row._id || "");
    const count = Number(row.count) || 0;
    const amount = roundMoney(row.amount || 0);
    totalCount += count;
    totalAmount = roundMoney(totalAmount + amount);
    if (PENDING_REFUND_STATUSES.includes(status)) {
      pendingCount += count;
      pendingAmount = roundMoney(pendingAmount + amount);
    } else if (status === REFUND_STATUSES.APPROVED) {
      approvedCount += count;
      approvedAmount = roundMoney(approvedAmount + amount);
    } else if (status === REFUND_STATUSES.REJECTED) {
      rejectedCount += count;
      rejectedAmount = roundMoney(rejectedAmount + amount);
    }
  }

  const walletBalance = roundMoney(profile?.availableBalance ?? 0);
  const availableRefundAmount = computeAvailableRefundAmount(walletBalance, pendingAmount);

  const profileCustomerType = normalizeCustomerType(profile?.customerType);

  return {
    pending: pendingCount,
    approved: approvedCount,
    rejected: rejectedCount,
    total: totalCount,
    customerType: profileCustomerType,
    accountCurrency: getAccountCurrency(profileCustomerType),
    walletBalance,
    currentWalletBalance: walletBalance,
    // Legacy key kept for backward compatibility: raw wallet balance.
    availableBalance: walletBalance,
    pendingRefundAmount: pendingAmount,
    totalPendingAmount: pendingAmount,
    approvedAmount,
    rejectedAmount,
    availableRefundAmount,
    totalAmount,
    // Legacy compatibility fields.
    totalSentToBank: approvedAmount,
    totalBackToWallet: 0,
    totalRefunds: totalCount,
    email: profile?.email || "",
    clientName: profile?.displayName || profile?.email || "",
  };
}

export async function getUserRefunds(
  uid,
  { status, type, search, dateFrom, dateTo, page, limit, user = null } = {}
) {
  const safeUid = String(uid || "").trim();
  if (!safeUid) throw domainError(401, "Authentication required.", "AUTH_REQUIRED");
  const db = await getDb();
  const refunds = db.collection(REFUNDS_COLLECTION);

  const conditions = [{ uid: safeUid, ...CLAIM_STATUS_SCOPE }];
  const statuses = expandRefundStatusFilter(status);
  if (statuses) conditions.push({ status: { $in: statuses } });
  const normalizedType = normalizeRefundType(type);
  if (normalizedType) conditions.push({ type: normalizedType });

  const term = sanitizeSingleLineText(search, 200);
  if (term) {
    conditions.push({ $or: buildClaimSearchClauses(term) });
  }

  const createdFilter = buildDateFilter(dateFrom, dateTo);
  if (createdFilter) conditions.push({ createdAt: createdFilter });

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };
  const { safePage, safeLimit } = normalizePaging(page, limit, 20, 100);

  const [total, docs] = await Promise.all([
    refunds.countDocuments(filter),
    refunds
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .toArray(),
  ]);

  return {
    refunds: docs.map((doc) => serializeClaim(doc, { user })),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}

export async function findUserRefundClaim(uid, refundId) {
  const safeUid = String(uid || "").trim();
  const _id = parseObjectId(refundId);
  if (!safeUid || !_id) return null;
  const db = await getDb();
  return db.collection(REFUNDS_COLLECTION).findOne({
    _id,
    uid: safeUid,
    ...CLAIM_STATUS_SCOPE,
  });
}

export async function getUserRefundById(uid, refundId, { user = null } = {}) {
  const doc = await findUserRefundClaim(uid, refundId);
  return doc ? serializeClaim(doc, { user }) : null;
}

// ---------------------------------------------------------------------------
// Admin reads
// ---------------------------------------------------------------------------
export async function getAdminRefundClaims({
  status,
  type,
  search,
  dateFrom,
  dateTo,
  page,
  limit,
  sort,
} = {}) {
  const db = await getDb();
  const refunds = db.collection(REFUNDS_COLLECTION);
  const conditions = [{ ...CLAIM_SCOPE }];

  const statuses = expandRefundStatusFilter(status);
  if (statuses) conditions.push({ status: { $in: statuses } });
  const normalizedType = normalizeRefundType(type);
  if (normalizedType) conditions.push({ type: normalizedType });

  const term = sanitizeSingleLineText(search, 200);
  if (term) {
    const clauses = buildClaimSearchClauses(term);
    clauses.push({ uid: { $regex: escapeRegex(term), $options: "i" } });
    const matchingUsers = await db
      .collection(USERS_COLLECTION)
      .find(
        {
          $or: [
            { displayName: { $regex: escapeRegex(term), $options: "i" } },
            { email: { $regex: escapeRegex(term), $options: "i" } },
            { customId: { $regex: escapeRegex(term), $options: "i" } },
          ],
        },
        { projection: { uid: 1 } }
      )
      .limit(200)
      .toArray();
    if (matchingUsers.length > 0) {
      clauses.push({ uid: { $in: matchingUsers.map((u) => String(u.uid)) } });
    }
    conditions.push({ $or: clauses });
  }

  const createdFilter = buildDateFilter(dateFrom, dateTo);
  if (createdFilter) conditions.push({ createdAt: createdFilter });

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };
  const { safePage, safeLimit } = normalizePaging(page, limit, 20, 100);
  const sortSpec = ADMIN_REFUND_SORTS[sort] || ADMIN_REFUND_SORTS.newest;

  const [total, docs] = await Promise.all([
    refunds.countDocuments(filter),
    refunds
      .find(filter, { projection: { idempotencyKey: 0, approvalClaim: 0 } })
      .sort(sortSpec)
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .toArray(),
  ]);

  const usersByUid = await getUsersByUids(db, docs.map((doc) => doc.uid));
  const serialized = docs.map((doc) => serializeClaim(doc, { user: usersByUid.get(String(doc.uid)) || null }));

  return {
    refunds: serialized,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}

export async function getAdminRefundStats() {
  const db = await getDb();
  const rows = await db
    .collection(REFUNDS_COLLECTION)
    .aggregate([
      { $match: { ...CLAIM_SCOPE } },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          amount: {
            $sum: {
              $convert: { input: "$amount", to: "double", onError: 0, onNull: 0 },
            },
          },
        },
      },
    ])
    .toArray();

  let totalCount = 0;
  let totalAmount = 0;
  let pendingCount = 0;
  let pendingAmount = 0;
  let approvedCount = 0;
  let approvedAmount = 0;
  let rejectedCount = 0;
  let rejectedAmount = 0;
  const pendingStatusCounts = { pending: 0, under_review: 0, in_review: 0 };

  for (const row of rows) {
    const status = String(row._id || "");
    const count = Number(row.count) || 0;
    const amount = roundMoney(row.amount || 0);
    totalCount += count;
    totalAmount = roundMoney(totalAmount + amount);
    if (PENDING_REFUND_STATUSES.includes(status)) {
      pendingCount += count;
      pendingAmount = roundMoney(pendingAmount + amount);
      if (Object.hasOwn(pendingStatusCounts, status)) pendingStatusCounts[status] += count;
    } else if (status === REFUND_STATUSES.APPROVED) {
      approvedCount += count;
      approvedAmount = roundMoney(approvedAmount + amount);
    } else if (status === REFUND_STATUSES.REJECTED) {
      rejectedCount += count;
      rejectedAmount = roundMoney(rejectedAmount + amount);
    }
  }

  return {
    totalCount,
    totalAmount,
    pendingCount,
    pendingAmount,
    approvedCount,
    approvedAmount,
    rejectedCount,
    rejectedAmount,
    pendingStatusCounts,
  };
}

export async function findAdminRefundClaim(refundId) {
  const _id = parseObjectId(refundId);
  if (!_id) return null;
  const db = await getDb();
  return db.collection(REFUNDS_COLLECTION).findOne({
    _id,
    ...CLAIM_SCOPE,
  });
}

export async function getAdminRefundDetail(refundId) {
  const doc = await findAdminRefundClaim(refundId);
  if (!doc) return null;
  const db = await getDb();
  const user = await db
    .collection(USERS_COLLECTION)
    .findOne({ uid: String(doc.uid) }, { projection: USER_REFUND_PROFILE_PROJECTION });
  const [summary, depositDoc] = await Promise.all([
    user ? getUserRefundSummary(doc.uid, { user }) : null,
    doc.type === REFUND_TYPES.ONE_DEPOSIT && parseObjectId(doc.depositId)
      ? db.collection(DEPOSITS_COLLECTION).findOne({ _id: parseObjectId(doc.depositId) })
      : Promise.resolve(null),
  ]);

  return {
    refund: serializeClaim(doc, { user }),
    client: user
      ? {
          uid: String(user.uid),
          displayName: user.displayName || null,
          email: user.email || null,
          customId: user.customId || null,
          accountStatus: user.accountStatus || null,
          customerType: normalizeCustomerType(user.customerType),
          accountCurrency: getAccountCurrency(normalizeCustomerType(user.customerType)),
          walletBalance: summary?.walletBalance ?? roundMoney(user.availableBalance ?? 0),
          pendingRefundAmount: summary?.pendingRefundAmount ?? 0,
          availableRefundAmount: summary?.availableRefundAmount ?? 0,
          pendingCount: summary?.pending ?? 0,
          approvedCount: summary?.approved ?? 0,
          rejectedCount: summary?.rejected ?? 0,
        }
      : null,
    liveDeposit: depositDoc ? serializeDepositSnapshot(depositDoc) : null,
  };
}

// ---------------------------------------------------------------------------
// Payment proof storage (MongoDB-backed binary documents, like ticket files)
// ---------------------------------------------------------------------------
function proofDataToBuffer(data) {
  if (!data) return Buffer.alloc(0);
  if (Buffer.isBuffer(data)) return data;
  if (typeof data.value === "function") {
    const value = data.value();
    return Buffer.isBuffer(value) ? value : Buffer.from(value);
  }
  if (data.buffer) return Buffer.from(data.buffer);
  return Buffer.from(data);
}

export async function saveRefundProof({ refundId, uid, file, uploadedBy } = {}) {
  const check = validateRefundProof({
    name: file?.name,
    type: file?.type,
    buffer: file?.buffer,
  });
  if (!check.ok) {
    throw domainError(400, check.message, "REFUND_PROOF_INVALID");
  }
  const db = await getDb();
  const _id = new ObjectId();
  const now = new Date();
  const doc = {
    _id,
    refundId: String(refundId),
    uid: String(uid),
    name: check.name,
    size: check.size,
    type: check.type,
    ext: check.ext,
    data: Buffer.isBuffer(file.buffer) ? file.buffer : Buffer.from(file.buffer),
    uploadedByUid: uploadedBy?.uid ? String(uploadedBy.uid) : null,
    uploadedByName: uploadedBy?.name || null,
    uploadedByEmail: uploadedBy?.email || null,
    uploadedAt: now,
  };
  await db.collection(PROOFS_COLLECTION).insertOne(doc);
  return {
    id: String(_id),
    name: doc.name,
    size: doc.size,
    type: doc.type,
    uploadedAt: now,
    uploadedByUid: doc.uploadedByUid,
    uploadedByName: doc.uploadedByName,
  };
}

export async function getRefundProofDocument(proofId, { refundId, uid } = {}) {
  const _id = parseObjectId(proofId);
  if (!_id) return null;
  const db = await getDb();
  const filter = { _id };
  if (refundId) filter.refundId = String(refundId);
  if (uid) filter.uid = String(uid);
  return db.collection(PROOFS_COLLECTION).findOne(filter);
}

export function readRefundProofBuffer(doc) {
  return proofDataToBuffer(doc?.data);
}

export async function deleteRefundProof(proofId) {
  const _id = parseObjectId(proofId);
  if (!_id) return false;
  const db = await getDb();
  const result = await db.collection(PROOFS_COLLECTION).deleteOne({ _id });
  return (result.deletedCount || 0) > 0;
}

export function buildProofResponseHeaders(doc, { download = false } = {}) {
  const type = doc?.type || "application/octet-stream";
  const filename = sanitizeSingleLineText(doc?.name || "payment-proof", 150) || "payment-proof";
  const encoded = encodeURIComponent(filename);
  return {
    "Content-Type": type,
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${encoded}"; filename*=UTF-8''${encoded}`,
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": String(proofDataToBuffer(doc?.data).length),
  };
}

// ---------------------------------------------------------------------------
// Approval (atomic wallet deduction + refund status + balance log)
// ---------------------------------------------------------------------------
function buildRefundDedupeKey(refundId) {
  return `refund_deduction:${String(refundId)}`;
}

function isTransactionUnsupportedError(error) {
  if (!error) return false;
  const code = error.code ?? error.errorResponse?.code;
  const codeName = error.codeName ?? error.errorResponse?.codeName;
  const message = String(error.message || error.errmsg || "");
  if (code === 20 || codeName === "IllegalOperation") return true;
  return /transaction numbers are only allowed|does not support transactions|transactions are not supported|replica set.*transactions/i.test(
    message
  );
}

async function assertApprovalEligibility(db, claim, { session = null, conflictStatus = 409, excludeRefundId = null } = {}) {
  const amountCheck = parseRefundAmount(claim.amount);
  if (!amountCheck.ok) {
    throw domainError(409, "The refund amount is invalid and cannot be approved.", "REFUND_AMOUNT_INVALID");
  }
  const options = session ? { session } : {};

  if (claim.type === REFUND_TYPES.ONE_DEPOSIT) {
    const depositId = String(claim.depositId || "");
    if (!isValidObjectIdString(depositId)) {
      throw domainError(
        conflictStatus,
        "The deposit linked to this refund request is no longer valid.",
        "REFUND_DEPOSIT_INVALID"
      );
    }
    const deposit = await db.collection(DEPOSITS_COLLECTION).findOne({ _id: new ObjectId(depositId) }, options);
    if (!deposit) {
      throw domainError(
        conflictStatus,
        "The deposit linked to this refund request no longer exists.",
        "REFUND_DEPOSIT_NOT_FOUND"
      );
    }
    if (String(deposit.uid || "") !== String(claim.uid)) {
      throw domainError(
        conflictStatus,
        "The deposit no longer belongs to this client.",
        "REFUND_DEPOSIT_OWNERSHIP"
      );
    }
    if (deposit.status !== "approved") {
      throw domainError(
        conflictStatus,
        `The deposit is no longer eligible for a refund (current status: ${deposit.status || "unknown"}).`,
        "REFUND_DEPOSIT_NOT_APPROVED"
      );
    }
    const expectedAmount = roundMoney(deposit.creditedUSD ?? deposit.amount ?? 0);
    if (toCents(expectedAmount) !== amountCheck.cents) {
      throw domainError(
        conflictStatus,
        `The deposit amount ($${expectedAmount.toFixed(2)}) no longer matches the refund amount ($${amountCheck.amount.toFixed(2)}).`,
        "REFUND_AMOUNT_MISMATCH"
      );
    }
    const otherApproved = await db.collection(REFUNDS_COLLECTION).findOne(
      {
        _id: excludeRefundId ? { $ne: excludeRefundId } : { $exists: true },
        uid: String(claim.uid),
        status: REFUND_STATUSES.APPROVED,
        type: REFUND_TYPES.ONE_DEPOSIT,
        depositId,
      },
      options
    );
    if (otherApproved) {
      throw domainError(
        conflictStatus,
        `This deposit has already been refunded under ${otherApproved.requestId || "another approved request"}.`,
        "REFUND_DEPOSIT_ALREADY_REFUNDED"
      );
    }
  }

  const user = await db
    .collection(USERS_COLLECTION)
    .findOne(
      { uid: String(claim.uid) },
      { projection: { availableBalance: 1, email: 1 }, ...options }
    );
  if (!user) {
    throw domainError(404, "The client account was not found.", "REFUND_USER_NOT_FOUND");
  }
  if (toCents(user.availableBalance ?? 0) < amountCheck.cents) {
    const currentBalance = roundMoney(user.availableBalance ?? 0);
    throw domainError(
      conflictStatus,
      `Insufficient wallet balance. The client currently has $${currentBalance.toFixed(2)}, which is less than the refund amount of $${amountCheck.amount.toFixed(2)}.`,
      "REFUND_INSUFFICIENT_BALANCE"
    );
  }
}

function buildApprovalSet({ approver, adminNote, proofMetadata, now }) {
  return {
    status: REFUND_STATUSES.APPROVED,
    approvedAt: now,
    reviewedAt: now,
    updatedAt: now,
    rejectionReason: null,
    adminNote: adminNote || null,
    approverUid: approver.uid,
    approverName: approver.name || null,
    approverEmail: approver.email || null,
    approverRole: approver.role || null,
    proof: {
      id: String(proofMetadata.id),
      name: proofMetadata.name,
      size: Number(proofMetadata.size || 0),
      type: proofMetadata.type,
      uploadedAt: proofMetadata.uploadedAt || now,
      uploadedByUid: proofMetadata.uploadedByUid || approver.uid,
      uploadedByName: proofMetadata.uploadedByName || approver.name || null,
    },
  };
}

function buildDeductionLog({
  uid,
  email,
  amount,
  balanceBefore,
  balanceAfter,
  claim,
  rawId,
  approver,
  note,
  proof,
  logId,
  now,
}) {
  const requestLabel = claim.requestId || rawId;
  const approverLabel = approver.name || approver.email || "Admin";
  return {
    _id: logId,
    uid: String(uid),
    email: email || "",
    type: "refund",
    amount: -roundMoney(amount),
    balanceBefore: roundMoney(balanceBefore),
    balanceAfter: roundMoney(balanceAfter),
    description: `Refund ${requestLabel} approved by ${approverLabel}`,
    referenceId: String(rawId),
    referenceType: "refund",
    dedupeKey: buildRefundDedupeKey(rawId),
    metadata: {
      refundId: String(rawId),
      requestId: claim.requestId || null,
      refundType: claim.type || null,
      approverUid: approver.uid,
      approverName: approver.name || null,
      approverEmail: approver.email || null,
      approverRole: approver.role || null,
      proofId: proof?.id ? String(proof.id) : null,
      proofName: proof?.name || null,
      adminNote: note || null,
    },
    createdAt: now,
  };
}

async function approveRefundWithoutTransaction({
  db,
  current,
  approvalSet,
  rawId,
  _id,
  uid,
  now,
  approver,
  note,
  proof,
  amountCheck,
}) {
  const refunds = db.collection(REFUNDS_COLLECTION);
  const users = db.collection(USERS_COLLECTION);
  const balanceLogs = db.collection(BALANCE_LOGS_COLLECTION);
  const token = randomUUID();
  const staleBefore = new Date(now.getTime() - APPROVAL_CLAIM_STALE_MS);

  const claimedRow = unwrapFindOneAndUpdate(
    await refunds.findOneAndUpdate(
      {
        _id,
        uid,
        status: { $in: PENDING_REFUND_STATUSES },
        $or: [
          { approvalClaim: { $exists: false } },
          { approvalClaim: null },
          { "approvalClaim.at": { $lt: staleBefore } },
        ],
      },
      { $set: { approvalClaim: { token, at: now } } },
      { returnDocument: "after" }
    )
  );
  if (!claimedRow) {
    const latest = await refunds.findOne({ _id, uid }, { projection: { status: 1 } });
    if (latest && !isPendingRefundStatus(latest.status)) {
      throw domainError(409, "This refund request has already been processed.", "REFUND_ALREADY_PROCESSED");
    }
    throw domainError(
      409,
      "This refund request is already being processed. Please try again.",
      "REFUND_IN_PROGRESS"
    );
  }

  let walletDeducted = false;
  let logId = null;
  let logInserted = false;
  try {
    await assertApprovalEligibility(db, claimedRow, { conflictStatus: 409, excludeRefundId: _id });

    const amount = amountCheck.amount;
    const updatedUser = unwrapFindOneAndUpdate(
      await users.findOneAndUpdate(
        { uid, availableBalance: { $gte: amount } },
        { $inc: { availableBalance: -amount }, $set: { updatedAt: now } },
        { returnDocument: "after" }
      )
    );
    if (!updatedUser) {
      const userDoc = await users.findOne({ uid }, { projection: { availableBalance: 1 } });
      const currentBalance = roundMoney(userDoc?.availableBalance ?? 0);
      throw domainError(
        409,
        `Insufficient wallet balance. The client currently has $${currentBalance.toFixed(2)}, which is less than the refund amount of $${amount.toFixed(2)}.`,
        "REFUND_INSUFFICIENT_BALANCE"
      );
    }
    walletDeducted = true;

    const balanceAfter = roundMoney(updatedUser.availableBalance ?? 0);
    const balanceBefore = roundMoney(balanceAfter + amount);
    logId = new ObjectId();
    try {
      await balanceLogs.insertOne(
        buildDeductionLog({
          uid,
          email: current.email || updatedUser.email || "",
          amount,
          balanceBefore,
          balanceAfter,
          claim: claimedRow,
          rawId,
          approver,
          note,
          proof,
          logId,
          now,
        })
      );
      logInserted = true;
    } catch (error) {
      if (error?.code === 11000) {
        throw domainError(
          409,
          "This refund deduction has already been recorded.",
          "REFUND_ALREADY_PROCESSED"
        );
      }
      throw error;
    }

    const finalized = unwrapFindOneAndUpdate(
      await refunds.findOneAndUpdate(
        {
          _id,
          uid,
          status: { $in: PENDING_REFUND_STATUSES },
          "approvalClaim.token": token,
        },
        { $set: approvalSet, $unset: { approvalClaim: "" } },
        { returnDocument: "after" }
      )
    );
    if (!finalized) {
      throw domainError(409, "This refund request has already been processed.", "REFUND_ALREADY_PROCESSED");
    }

    return {
      refund: finalized,
      walletBalanceBefore: balanceBefore,
      walletBalanceAfter: balanceAfter,
      balanceLogId: String(logId),
    };
  } catch (error) {
    if (logInserted && logId) {
      await balanceLogs
        .deleteOne({ _id: logId, dedupeKey: buildRefundDedupeKey(rawId) })
        .catch(() => {});
    }
    if (walletDeducted) {
      await users
        .updateOne(
          { uid },
          { $inc: { availableBalance: amountCheck.amount }, $set: { updatedAt: new Date() } }
        )
        .catch(() => {});
    }
    await refunds
      .updateOne({ _id, uid, "approvalClaim.token": token }, { $unset: { approvalClaim: "" } })
      .catch(() => {});
    throw error;
  }
}

export async function approveRefundClaim(refundId, { approver, adminNote = "", proof = null } = {}) {
  const rawId = String(refundId || "");
  const _id = parseObjectId(rawId);
  if (!_id) throw domainError(404, "Refund request not found.", "REFUND_NOT_FOUND");
  const approverInfo = normalizeApprover(approver);

  const note = sanitizeMultilineText(adminNote, MAX_ADMIN_NOTE_LENGTH + 1);
  if (note.length > MAX_ADMIN_NOTE_LENGTH) {
    throw domainError(
      400,
      `Admin note must be ${MAX_ADMIN_NOTE_LENGTH} characters or fewer.`,
      "REFUND_NOTE_TOO_LONG"
    );
  }
  if (!proof || !proof.id || !proof.name || !proof.type) {
    throw domainError(
      400,
      "Payment proof image is required before approving a refund.",
      "REFUND_PROOF_REQUIRED"
    );
  }

  const db = await getDb();
  const refunds = db.collection(REFUNDS_COLLECTION);
  const initial = await refunds.findOne({ _id, ...CLAIM_SCOPE });
  if (!initial) throw domainError(404, "Refund request not found.", "REFUND_NOT_FOUND");
  if (!isPendingRefundStatus(initial.status)) {
    throw domainError(
      409,
      `This refund request has already been ${initial.status === "approved" ? "approved" : "rejected"}.`,
      "REFUND_ALREADY_PROCESSED"
    );
  }

  const uid = String(initial.uid);
  const lock = await acquireRefundLock(db, uid);
  try {
    const current = await refunds.findOne({ _id, uid, ...CLAIM_STATUS_SCOPE });
    if (!current) throw domainError(404, "Refund request not found.", "REFUND_NOT_FOUND");
    if (!isPendingRefundStatus(current.status)) {
      throw domainError(
        409,
        `This refund request has already been ${current.status === "approved" ? "approved" : "rejected"}.`,
        "REFUND_ALREADY_PROCESSED"
      );
    }

    const amountCheck = parseRefundAmount(current.amount);
    if (!amountCheck.ok) {
      throw domainError(409, "The refund amount is invalid and cannot be approved.", "REFUND_AMOUNT_INVALID");
    }
    const amount = amountCheck.amount;
    const now = new Date();
    const approvalSet = buildApprovalSet({ approver: approverInfo, adminNote: note, proofMetadata: proof, now });

    const client = await clientPromise;
    const session = client.startSession();
    let transactionResult = null;
    let transactionUnsupported = false;
    try {
      await session.withTransaction(async () => {
        const txRefund = await refunds.findOne({ _id, uid, ...CLAIM_STATUS_SCOPE }, { session });
        if (!txRefund) throw domainError(404, "Refund request not found.", "REFUND_NOT_FOUND");
        if (!isPendingRefundStatus(txRefund.status)) {
          throw domainError(
            409,
            "This refund request has already been processed.",
            "REFUND_ALREADY_PROCESSED"
          );
        }

        await assertApprovalEligibility(db, txRefund, {
          session,
          conflictStatus: 409,
          excludeRefundId: _id,
        });

        const claimed = unwrapFindOneAndUpdate(
          await refunds.findOneAndUpdate(
            { _id, uid, status: { $in: PENDING_REFUND_STATUSES } },
            { $set: approvalSet },
            { returnDocument: "after", session }
          )
        );
        if (!claimed) {
          throw domainError(
            409,
            "This refund request has already been processed.",
            "REFUND_ALREADY_PROCESSED"
          );
        }

        const updatedUser = unwrapFindOneAndUpdate(
          await db.collection(USERS_COLLECTION).findOneAndUpdate(
            { uid, availableBalance: { $gte: amount } },
            { $inc: { availableBalance: -amount }, $set: { updatedAt: now } },
            { returnDocument: "after", session }
          )
        );
        if (!updatedUser) {
          const userDoc = await db
            .collection(USERS_COLLECTION)
            .findOne({ uid }, { projection: { availableBalance: 1 }, session });
          const currentBalance = roundMoney(userDoc?.availableBalance ?? 0);
          throw domainError(
            409,
            `Insufficient wallet balance. The client currently has $${currentBalance.toFixed(2)}, which is less than the refund amount of $${amount.toFixed(2)}.`,
            "REFUND_INSUFFICIENT_BALANCE"
          );
        }

        const balanceAfter = roundMoney(updatedUser.availableBalance ?? 0);
        const balanceBefore = roundMoney(balanceAfter + amount);
        const logId = new ObjectId();
        try {
          await db.collection(BALANCE_LOGS_COLLECTION).insertOne(
            buildDeductionLog({
              uid,
              email: txRefund.email || updatedUser.email || "",
              amount,
              balanceBefore,
              balanceAfter,
              claim: txRefund,
              rawId,
              approver: approverInfo,
              note,
              proof: approvalSet.proof,
              logId,
              now,
            }),
            { session }
          );
        } catch (error) {
          if (error?.code === 11000) {
            throw domainError(
              409,
              "This refund deduction has already been recorded.",
              "REFUND_ALREADY_PROCESSED"
            );
          }
          throw error;
        }

        transactionResult = {
          refund: claimed,
          walletBalanceBefore: balanceBefore,
          walletBalanceAfter: balanceAfter,
          balanceLogId: String(logId),
        };
      });
    } catch (error) {
      if (isTransactionUnsupportedError(error)) {
        transactionUnsupported = true;
      } else {
        throw error;
      }
    } finally {
      await session.endSession().catch(() => {});
    }

    const result = transactionUnsupported
      ? await approveRefundWithoutTransaction({
          db,
          current,
          approvalSet,
          rawId,
          _id,
          uid,
          now,
          approver: approverInfo,
          note,
          proof: approvalSet.proof,
          amountCheck,
        })
      : transactionResult;

    if (!result) {
      throw domainError(500, "Unable to approve the refund request.", "REFUND_APPROVE_FAILED");
    }

    return {
      ...result,
      refund: serializeClaim(result.refund),
    };
  } finally {
    await releaseRefundLock(db, lock);
  }
}

export async function rejectRefundClaim(refundId, { approver, rejectionReason, adminNote = "" } = {}) {
  const rawId = String(refundId || "");
  const _id = parseObjectId(rawId);
  if (!_id) throw domainError(404, "Refund request not found.", "REFUND_NOT_FOUND");
  const approverInfo = normalizeApprover(approver);

  const reason = sanitizeMultilineText(rejectionReason, MAX_REJECTION_REASON_LENGTH + 1);
  if (!reason) {
    throw domainError(400, "Please provide a rejection reason.", "REFUND_REJECTION_REASON_REQUIRED");
  }
  if (reason.length > MAX_REJECTION_REASON_LENGTH) {
    throw domainError(
      400,
      `Rejection reason must be ${MAX_REJECTION_REASON_LENGTH} characters or fewer.`,
      "REFUND_REJECTION_REASON_TOO_LONG"
    );
  }
  const note = sanitizeMultilineText(adminNote, MAX_ADMIN_NOTE_LENGTH + 1);
  if (note.length > MAX_ADMIN_NOTE_LENGTH) {
    throw domainError(
      400,
      `Admin note must be ${MAX_ADMIN_NOTE_LENGTH} characters or fewer.`,
      "REFUND_NOTE_TOO_LONG"
    );
  }

  const db = await getDb();
  const refunds = db.collection(REFUNDS_COLLECTION);
  const initial = await refunds.findOne({ _id, ...CLAIM_SCOPE });
  if (!initial) throw domainError(404, "Refund request not found.", "REFUND_NOT_FOUND");
  if (!isPendingRefundStatus(initial.status)) {
    throw domainError(
      409,
      `This refund request has already been ${initial.status === "approved" ? "approved" : "rejected"}.`,
      "REFUND_ALREADY_PROCESSED"
    );
  }

  const uid = String(initial.uid);
  const lock = await acquireRefundLock(db, uid);
  try {
    const now = new Date();
    const update = {
      status: REFUND_STATUSES.REJECTED,
      rejectionReason: reason,
      rejectedAt: now,
      reviewedAt: now,
      updatedAt: now,
      approverUid: approverInfo.uid,
      approverName: approverInfo.name || null,
      approverEmail: approverInfo.email || null,
      approverRole: approverInfo.role || null,
    };
    if (note) update.adminNote = note;

    const updated = unwrapFindOneAndUpdate(
      await refunds.findOneAndUpdate(
        { _id, uid, status: { $in: PENDING_REFUND_STATUSES } },
        { $set: update },
        { returnDocument: "after" }
      )
    );
    if (!updated) {
      throw domainError(409, "This refund request has already been processed.", "REFUND_ALREADY_PROCESSED");
    }
    return { refund: serializeClaim(updated) };
  } finally {
    await releaseRefundLock(db, lock);
  }
}
