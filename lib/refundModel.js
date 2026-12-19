import clientPromise from "./mongodb";
import { ObjectId } from "mongodb";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

async function getCollection() {
  const client = await clientPromise;
  return client.db(DB_NAME).collection("refunds");
}

export async function createRefundRequest({
  uid,
  email,
  amount,
  type, // "wallet_balance" or "one_deposit"
  bankAccountId = null,
  depositId = null,
  reason,
  status = "pending",
  metadata = {}
}) {
  const collection = await getCollection();
  const refund = {
    uid,
    email,
    amount: Number(amount || 0),
    type,
    bankAccountId: bankAccountId || null,
    depositId: depositId || null,
    reason: reason || "",
    status,
    metadata,
    createdAt: new Date(),
  };

  const result = await collection.insertOne(refund);
  return { ...refund, _id: result.insertedId };
}

export async function getRefundsByUid(uid, { status, type, search } = {}) {
  const collection = await getCollection();

  const filter = { uid };
  if (status) filter.status = status;
  if (type) filter.type = type;

  if (search && search.trim()) {
    const searchRegex = new RegExp(search.trim(), "i");
    filter.$or = [
      { reason: searchRegex },
      { "bankAccountId": searchRegex }, // will be filtered against bank account fields
    ];
  }

  const refunds = await collection
    .find(filter)
    .sort({ createdAt: -1 })
    .toArray();

  return refunds.map((ref) => ({
    ...ref,
    _id: ref._id.toString(),
  }));
}

export async function getRefundById(refundId) {
  const collection = await getCollection();
  return collection.findOne({ _id: new ObjectId(refundId) });
}

export async function updateRefundStatus(refundId, status, rejectionReason = null) {
  const collection = await getCollection();

  const updateDoc = { status };
  if (status === "rejected" && rejectionReason) {
    updateDoc.rejectionReason = rejectionReason;
  }

  const result = await collection.findOneAndUpdate(
    { _id: new ObjectId(refundId) },
    { $set: updateDoc },
    { returnDocument: "after" }
  );

  return result;
}

export async function countRefundsByUid(uid, { status } = {}) {
  const collection = await getCollection();

  const filter = { uid };
  if (status) filter.status = status;

  return collection.countDocuments(filter);
}

export async function countRefundsByStatus(uid) {
  const collection = await getCollection();

  const [pending, approved, rejected, total] = await Promise.all([
    collection.countDocuments({ uid, status: "pending" }),
    collection.countDocuments({ uid, status: "approved" }),
    collection.countDocuments({ uid, status: "rejected" }),
    collection.countDocuments({ uid }),
  ]);

  return { pending, approved, rejected, total };
}

export async function getRecentRefunds(uid, limit = 10) {
  const collection = await getCollection();

  return collection
    .find({ uid })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
}