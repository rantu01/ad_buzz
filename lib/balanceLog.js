import clientPromise from "./mongodb";
import { initializeIndexes } from "./indexes";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

export async function createBalanceLog({ uid, email, type, amount, balanceBefore, balanceAfter, description, referenceId, referenceType, metadata = {} }) {
  const client = await clientPromise;
  const db = client.db(DB_NAME);

  const log = {
    uid,
    email: email || "",
    type,
    amount: Number(amount || 0),
    balanceBefore: Number(balanceBefore || 0),
    balanceAfter: Number(balanceAfter || 0),
    description: description || "",
    referenceId: referenceId || null,
    referenceType: referenceType || null,
    metadata,
    createdAt: new Date(),
  };

  const result = await db.collection("balanceLogs").insertOne(log);
  return { ...log, _id: result.insertedId };
}

export async function getBalanceLogs({ uid, type, startDate, endDate, page = 1, limit = 50, search = "" }) {
  await initializeIndexes();
  const client = await clientPromise;
  const db = client.db(DB_NAME);

  const query = {};
  if (uid && uid !== "all") query.uid = uid;

  if (type && type !== "all") {
    query.type = type;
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
    const searchRegex = new RegExp(search.trim(), "i");
    query.$or = [
      { email: searchRegex },
      { description: searchRegex },
      { referenceId: searchRegex },
      { referenceType: searchRegex },
    ];
  }

  const [total, logs, summaryRows] = await Promise.all([
    db.collection("balanceLogs").countDocuments(query),
    db
      .collection("balanceLogs")
      .find(query)
      .project({ uid: 1, email: 1, type: 1, amount: 1, balanceBefore: 1, balanceAfter: 1, description: 1, referenceId: 1, referenceType: 1, createdAt: 1 })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    db
      .collection("balanceLogs")
      .aggregate([
        { $match: query },
        { $group: { _id: null, totalAmount: { $sum: "$amount" } } },
      ])
      .toArray(),
  ]);

  const summary = {
    totalAmount: Number(summaryRows[0]?.totalAmount || 0),
  };

  return { logs, total, page, limit, totalPages: Math.ceil(total / limit), summary };
}
