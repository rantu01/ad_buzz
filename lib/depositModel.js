import clientPromise from "./mongodb";
import { ObjectId } from "mongodb";
import { DEPOSIT_LIST_PROJECTION } from "./projections";
import { initializeIndexes } from "./indexes";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

async function getDepositsCollection() {
  await initializeIndexes();
  const client = await clientPromise;
  return client.db(DB_NAME).collection("deposits");
}

export async function createDeposit({
  uid,
  email,
  amount,
  amountBDT,
  account,
  transactionRef,
  creditedUSD,
  paymentMethod,
  screenshotBase64 = null,
  customerType = null,
  currency = null,
  amountUSDT = null,
  usdtRate = null,
  network = null,
}) {
  const collection = await getDepositsCollection();
  
  const deposit = {
    uid,
    email,
    amount: Number(amount),
    amountBDT: amountBDT ? Number(amountBDT) : null,
    account: account || null,
    transactionRef: transactionRef || null,
    creditedUSD: creditedUSD ? Number(creditedUSD) : null,
    paymentMethod: paymentMethod || null,
    screenshot: screenshotBase64 || null,
    status: "pending",
    createdAt: new Date(),
    approvedAt: null,
    rejectedAt: null,
    rejectionReason: null,
    rejectionFile: null,
  };

  // Global Client deposits are stored with their USDT amount/rate alongside
  // the USD-equivalent legacy fields. BDT deposits keep the exact legacy shape.
  if (customerType === "global_client" || currency === "USDT") {
    deposit.customerType = "global_client";
    deposit.currency = "USDT";
    deposit.amountUSDT =
      amountUSDT !== null && amountUSDT !== undefined ? Number(amountUSDT) : null;
    deposit.usdtRate = usdtRate !== null && usdtRate !== undefined ? Number(usdtRate) : null;
    if (network) deposit.network = network;
  }

  const result = await collection.insertOne(deposit);
  return { ...deposit, _id: result.insertedId };
}

export async function getDepositsByUid(uid) {
  const collection = await getDepositsCollection();
  const deposits = await collection.find({ uid }).project(DEPOSIT_LIST_PROJECTION).sort({ createdAt: -1 }).toArray();
  // Legacy documents predate rejectionFile/rejectionReason: normalize so
  // both panels always receive the keys (null when absent).
  return deposits.map((dep) => ({
    ...dep,
    rejectionReason: dep.rejectionReason ?? null,
    rejectionFile: dep.rejectionFile ?? null,
  }));
}

// ---------------------------------------------------------------------------
// Admin list helpers. All optional filters are ADDITIVE: when a parameter is
// absent the query, sort, and response shape are byte-for-byte the legacy
// behaviour, so existing callers (and stored data) are unaffected.
// ---------------------------------------------------------------------------

// User-supplied search text becomes a literal regex so characters like
// "(" or "." can never throw or widen the match.
function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Whitelisted sort keys. Every spec ends with _id so pagination stays
// deterministic when two deposits share the same amount or timestamp.
const DEPOSIT_SORTS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  amount_desc: { amount: -1, createdAt: -1, _id: -1 },
  amount_asc: { amount: 1, createdAt: -1, _id: -1 },
};

// Date-range bounds arrive as ISO strings computed in the admin's local
// timezone; invalid values are ignored rather than failing the request.
function toDateBoundary(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function getAllDeposits(status, { page, limit, search, sort, paymentMethod, dateFrom, dateTo } = {}) {
  await initializeIndexes();
  const client = await clientPromise;
  const db = client.db(DB_NAME);

  const filter = status ? { status } : {};

  // --- Optional search: customer name, email, transaction reference. ---
  const term = String(search || "").trim();
  if (term) {
    const pattern = { $regex: escapeRegex(term), $options: "i" };
    // A renamed customer must still be findable: resolve live profiles
    // first (same approach as adAccountRequestModel.getAllRequests).
    const matchingUsers = await db
      .collection("users")
      .find({ $or: [{ displayName: pattern }, { email: pattern }] }, { projection: { uid: 1 } })
      .toArray();
    filter.$or = [
      { email: pattern },
      { uid: pattern },
      { transactionRef: pattern },
      ...(matchingUsers.length > 0
        ? [{ uid: { $in: matchingUsers.map((u) => String(u.uid)) } }]
        : []),
    ];
  }

  // --- Optional payment-method filter (exact match on stored value). ---
  const pm = String(paymentMethod || "").trim();
  if (pm) filter.paymentMethod = pm;

  // --- Optional submission date range (inclusive). ---
  const from = toDateBoundary(dateFrom);
  const to = toDateBoundary(dateTo);
  if (from || to) {
    filter.createdAt = {
      ...(from ? { $gte: from } : {}),
      ...(to ? { $lte: to } : {}),
    };
  }

  const usePaging = Number.isFinite(Number(page)) && Number.isFinite(Number(limit)) && Number(limit) > 0;
  const safePage = usePaging ? Math.max(1, Math.floor(Number(page))) : 1;
  const safeLimit = usePaging ? Math.min(Math.floor(Number(limit)), 200) : 0;
  const sortSpec = DEPOSIT_SORTS[sort] || DEPOSIT_SORTS.newest;

  const listProjection = {
    _id: 1,
    uid: 1,
    email: 1,
    amount: 1,
    amountBDT: 1,
    account: 1,
    transactionRef: 1,
    creditedUSD: 1,
    paymentMethod: 1,
    customerType: 1,
    currency: 1,
    amountUSDT: 1,
    usdtRate: 1,
    network: 1,
    status: 1,
    reason: 1,
    rejectionReason: 1,
    approvedAt: 1,
    rejectedAt: 1,
    createdAt: 1,
    updatedAt: 1,
    screenshotAvailable: { $ne: [{ $ifNull: ["$screenshot", null] }, null] },
    rejectionFileAvailable: { $ne: [{ $ifNull: ["$rejectionFile", null] }, null] },
  };

  // $project deliberately runs BEFORE $sort: it strips the base64 screenshot
  // from every document first, so amount/date sorts can never hit MongoDB's
  // 32MB in-memory sort limit, while _id tie-breakers keep pagination stable.
  const [total, deposits] = await Promise.all([
    db.collection("deposits").countDocuments(filter),
    db.collection("deposits")
      .aggregate([
        { $match: filter },
        { $project: listProjection },
        { $sort: sortSpec },
        ...(usePaging ? [{ $skip: (safePage - 1) * safeLimit }, { $limit: safeLimit }] : []),
      ])
      .toArray(),
  ]);

  const paymentMethods = await db.collection("paymentMethods").find({}).project({ walletName: 1, bankName: 1, referenceId: 1 }).toArray();

  // Deposits store only uid/email: attach the customer's current display
  // name so the admin list can show who actually submitted the deposit.
  const uids = [...new Set(deposits.map((d) => (d.uid ? String(d.uid) : "")).filter(Boolean))];
  const users =
    uids.length > 0
      ? await db
          .collection("users")
          .find({ uid: { $in: uids } }, { projection: { uid: 1, displayName: 1 } })
          .toArray()
      : [];
  const nameByUid = new Map(users.map((u) => [String(u.uid), u.displayName || null]));

  const enriched = deposits.map((dep) => {
    const pmValue = dep.paymentMethod || "";
    const match = paymentMethods.find(
      (p) => p.walletName === pmValue || p.bankName === pmValue
    );
    return {
      ...dep,
      customerName: dep.uid ? nameByUid.get(String(dep.uid)) || null : null,
      // Legacy documents predate these keys: normalize so the admin panel
      // always receives them (null when absent).
      rejectionReason: dep.rejectionReason ?? null,
      rejectionFile: dep.rejectionFile ?? null,
      referenceId: match?.referenceId || null,
    };
  });

  if (!usePaging) return enriched;
  return { deposits: enriched, total, page: safePage, limit: safeLimit, totalPages: Math.max(1, Math.ceil(total / safeLimit)) };
}

// Summary numbers for the admin deposits page: per-status count plus the
// money each status represents (USD that gets credited + BDT the customer
// paid), and the distinct payment methods present in the data (drives the
// filter dropdown). Read-only aggregation — no writes, no schema changes.
export async function getDepositStats() {
  const collection = await getDepositsCollection();
  const [rows, paymentMethods] = await Promise.all([
    collection
      .aggregate([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            // $convert (not $toDouble) so one malformed amount can never
            // fail the whole summary (same rule as dashboard-summary).
            amountUSD: { $sum: { $convert: { input: "$amount", to: "double", onError: 0, onNull: 0 } } },
            amountBDT: { $sum: { $convert: { input: "$amountBDT", to: "double", onError: 0, onNull: 0 } } },
            amountUSDT: { $sum: { $convert: { input: "$amountUSDT", to: "double", onError: 0, onNull: 0 } } },
          },
        },
      ])
      .toArray(),
    collection.distinct("paymentMethod"),
  ]);

  const bucket = () => ({ count: 0, amountUSD: 0, amountBDT: 0, amountUSDT: 0 });
  const stats = { total: bucket(), pending: bucket(), approved: bucket(), rejected: bucket() };

  for (const row of rows) {
    const count = Number(row.count) || 0;
    const amountUSD = Number(row.amountUSD) || 0;
    const amountBDT = Number(row.amountBDT) || 0;
    const amountUSDT = Number(row.amountUSDT) || 0;
    stats.total.count += count;
    stats.total.amountUSD += amountUSD;
    stats.total.amountBDT += amountBDT;
    stats.total.amountUSDT += amountUSDT;
    // Unknown/legacy statuses still count toward the total above but never
    // overwrite a known bucket (Object.hasOwn also blocks __proto__ keys).
    if (typeof row._id === "string" && Object.hasOwn(stats, row._id)) {
      stats[row._id] = { count, amountUSD, amountBDT, amountUSDT };
    }
  }

  const methods = [
    ...new Set(
      paymentMethods.filter((m) => typeof m === "string" && m.trim().length > 0).map((m) => m.trim())
    ),
  ].sort((a, b) => a.localeCompare(b));

  return { stats, paymentMethods: methods };
}

export async function updateDepositStatus(depositId, status, approverUid = null, rejectionReason = null, rejectionFile = null) {
  const collection = await getDepositsCollection();

  const updateDoc = {
    status,
    ...(status === "approved" && { approvedAt: new Date(), approverUid }),
    ...(status === "rejected" && { rejectedAt: new Date(), rejectionReason, rejectionFile: rejectionFile || null }),
  };

  const result = await collection.findOneAndUpdate(
    { _id: new ObjectId(depositId) },
    { $set: updateDoc },
    { returnDocument: "after" }
  );

  return result;
}

export async function getDepositById(depositId) {
  const collection = await getDepositsCollection();
  return collection.findOne({ _id: new ObjectId(depositId) });
}

// Single source of truth for the deposits badge: pending requests only.
// { pending, items } where items = up to `limit` most recent pending
// deposits (lightweight summary for the notification dropdown).
// The client never derives this count itself, so SSE/polling/refresh can
// never duplicate or drift it — approve/reject flips status away from
// "pending" and the next read reflects the DB exactly.
export async function getPendingDepositState(limit = 20) {
  const collection = await getDepositsCollection();
  const [pending, total, items] = await Promise.all([
    collection.countDocuments({ status: "pending" }),
    collection.countDocuments({}),
    collection
      .find({ status: "pending" })
      .project({
        email: 1,
        uid: 1,
        amount: 1,
        amountBDT: 1,
        creditedUSD: 1,
        transactionRef: 1,
        createdAt: 1,
        customerType: 1,
        currency: 1,
        amountUSDT: 1,
        usdtRate: 1,
        network: 1,
      })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray(),
  ]);
  return { pending, total, items };
}
