import clientPromise from "./mongodb";
import { initializeIndexes } from "./indexes";
import {
  categoryMongoFilter,
  customerAllowedMongoFilter,
  isCustomerAllowedCategory,
  isCustomerAllowedNotification,
} from "./notificationCategories";
import { emitToUser } from "./sseManager";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

// Persistent notification log. Every ticket reply/stage change and every
// deposit stage (pending/approved/rejected) writes one document PER
// recipient, so each user has an independent read/unread state and a full
// history that survives refreshes and SSE reconnects.
//
// Document shape:
// {
//   uid,            // recipient Firebase uid (string)
//   role,           // "customer" | "staff" (recipient side, for filtering)
//   type,           // ticket_created | ticket_reply | ticket_stage |
//                  // deposit_pending | deposit_approved | deposit_rejected
//   title, body,    // human-readable content
//   link,           // in-app destination, e.g. "/admin/support-tickets"
//   refType,        // "ticket" | "deposit" | null
//   refId,          // referenced _id / ticketId (string) or null
//   read,           // boolean, per-recipient
//   readAt, createdAt
// }

async function getCollection() {
  await initializeIndexes();
  const client = await clientPromise;
  return client.db(DB_NAME).collection("notifications");
}

export async function createNotification({
  uid,
  role = "customer",
  type,
  title,
  body = "",
  link = null,
  refType = null,
  refId = null,
  dedupeKey = null,
}) {
  if (!uid || !type || !title) return null;
  if (role === "customer" && !isCustomerAllowedNotification({ type, refType })) {
    return null;
  }
  const collection = await getCollection();
  const doc = {
    uid: String(uid),
    role,
    type,
    title,
    body: body || "",
    link: link || null,
    refType: refType || null,
    refId: refId ? String(refId) : null,
    read: false,
    readAt: null,
    createdAt: new Date(),
  };
  if (dedupeKey) doc.dedupeKey = String(dedupeKey);
  if (doc.dedupeKey) {
    const existing = await collection.findOne({ uid: doc.uid, dedupeKey: doc.dedupeKey });
    if (existing) return existing;
  }
  let result;
  try {
    result = await collection.insertOne(doc);
  } catch (error) {
    if (error?.code === 11000 && doc.dedupeKey) {
      const existing = await collection.findOne({ uid: doc.uid, dedupeKey: doc.dedupeKey });
      if (existing) return existing;
    }
    throw error;
  }
  return { ...doc, _id: result.insertedId };
}

// Fan-out helper: one log row per recipient. Never throws (notification
// delivery must never break the ticket/deposit mutation itself).
export async function createNotificationsForUids(uids, payload) {
  try {
    const targets = Array.from(new Set((uids || []).filter(Boolean).map(String)));
    if (targets.length === 0 || !payload?.type || !payload?.title) return [];
    const role = payload.role || "customer";
    if (role === "customer" && !isCustomerAllowedNotification({ type: payload.type, refType: payload.refType })) {
      return [];
    }
    const collection = await getCollection();
    const now = new Date();
    const docs = targets.map((uid) => ({
      uid,
      role: payload.role || "customer",
      type: payload.type,
      title: payload.title,
      body: payload.body || "",
      link: payload.link || null,
      refType: payload.refType || null,
      refId: payload.refId ? String(payload.refId) : null,
      read: false,
      readAt: null,
      createdAt: now,
    }));
    for (const doc of docs) {
      if (payload.dedupeKey) doc.dedupeKey = `${String(payload.dedupeKey)}:${doc.uid}`;
    }
    const inserted = [];
    for (const doc of docs) {
      if (doc.dedupeKey) {
        const existing = await collection.findOne({ uid: doc.uid, dedupeKey: doc.dedupeKey });
        if (existing) {
          inserted.push(existing);
          continue;
        }
      }
      try {
        const result = await collection.insertOne(doc);
        inserted.push({ ...doc, _id: result.insertedId });
      } catch (error) {
        if (error?.code === 11000 && doc.dedupeKey) {
          const existing = await collection.findOne({ uid: doc.uid, dedupeKey: doc.dedupeKey });
          if (existing) inserted.push(existing);
        } else {
          throw error;
        }
      }
    }
    return inserted;
  } catch (error) {
    // Delivery is best-effort, but a silent failure looks exactly like
    // "notifications never trigger". Log it so a DB/index problem is visible.
    console.error("[notifications] fan-out failed:", error?.message || error);
    return [];
  }
}

export async function getNotificationsByUid(uid, { page, limit, unreadOnly = false, category = null, customerOnly = false } = {}) {
  const collection = await getCollection();
  const safeUid = String(uid);
  const customerFilter = customerOnly ? customerAllowedMongoFilter() : null;
  const unreadFilter = customerFilter
    ? { uid: safeUid, read: { $ne: true }, ...customerFilter }
    : { uid: safeUid, read: { $ne: true } };
  const requestUnreadFilter = {
    uid: safeUid,
    read: { $ne: true },
    ...categoryMongoFilter("request"),
  };

  const usePaging = Number.isFinite(Number(page)) && Number.isFinite(Number(limit)) && Number(limit) > 0;
  const safePage = usePaging ? Math.max(1, Math.floor(Number(page))) : 1;
  const safeLimit = usePaging ? Math.min(Math.floor(Number(limit)), 100) : 0;

  if (customerOnly && category && !isCustomerAllowedCategory(category)) {
    const [unread, requestUnread] = await Promise.all([
      collection.countDocuments(unreadFilter),
      collection.countDocuments(requestUnreadFilter),
    ]);
    if (!usePaging) return { notifications: [], total: 0, unread, requestUnread };
    return {
      notifications: [],
      total: 0,
      unread,
      requestUnread,
      page: safePage,
      limit: safeLimit,
      totalPages: 1,
    };
  }

  const conditions = [{ uid: safeUid }];
  if (customerFilter) conditions.push(customerFilter);
  const categoryFilter = categoryMongoFilter(category);
  if (categoryFilter) conditions.push(categoryFilter);
  if (unreadOnly) conditions.push({ read: { $ne: true } });
  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  const [total, unread, requestUnread, notifications] = await Promise.all([
    collection.countDocuments(filter),
    collection.countDocuments(unreadFilter),
    collection.countDocuments(requestUnreadFilter),
    collection
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(usePaging ? (safePage - 1) * safeLimit : 0)
      .limit(safeLimit || 50)
      .toArray(),
  ]);

  if (!usePaging) return { notifications, total, unread, requestUnread };
  return {
    notifications,
    total,
    unread,
    requestUnread,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}

export async function countUnreadNotifications(uid, { customerOnly = false } = {}) {
  if (!uid) return 0;
  const collection = await getCollection();
  const filter = { uid: String(uid), read: { $ne: true } };
  if (customerOnly) Object.assign(filter, customerAllowedMongoFilter());
  return collection.countDocuments(filter);
}

export async function countUnreadAdAccountRequestNotifications(uid) {
  if (!uid) return 0;
  const collection = await getCollection();
  return collection.countDocuments({
    uid: String(uid),
    read: { $ne: true },
    ...categoryMongoFilter("request"),
  });
}

export async function markNotificationsRead(uid, ids) {
  if (!uid || !Array.isArray(ids) || ids.length === 0) return 0;
  const collection = await getCollection();
  const { ObjectId } = await import("mongodb");
  const objectIds = ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  if (objectIds.length === 0) return 0;
  const result = await collection.updateMany(
    { uid: String(uid), _id: { $in: objectIds }, read: { $ne: true } },
    { $set: { read: true, readAt: new Date() } }
  );
  return result.modifiedCount || 0;
}

export async function markAllNotificationsRead(uid) {
  if (!uid) return 0;
  const collection = await getCollection();
  const result = await collection.updateMany(
    { uid: String(uid), read: { $ne: true } },
    { $set: { read: true, readAt: new Date() } }
  );
  return result.modifiedCount || 0;
}

// Mark every unread log row that references one ticket/deposit as read.
// Used when the user views that ticket/deposit: the bell must reflect
// what was seen immediately, without waiting for a refresh.
export async function markNotificationsReadByRef(uid, refType, refId) {
  if (!uid || !refType || !refId) return 0;
  const collection = await getCollection();
  const result = await collection.updateMany(
    { uid: String(uid), refType, refId: String(refId), read: { $ne: true } },
    { $set: { read: true, readAt: new Date() } }
  );
  return result.modifiedCount || 0;
}

// Mark every unread log row of the given types as read (e.g. all ticket
// logs when "mark all read" is pressed on the tickets page).
export async function markNotificationsReadByTypes(uid, types) {
  if (!uid || !Array.isArray(types) || types.length === 0) return 0;
  const collection = await getCollection();
  const result = await collection.updateMany(
    { uid: String(uid), type: { $in: types }, read: { $ne: true } },
    { $set: { read: true, readAt: new Date() } }
  );
  return result.modifiedCount || 0;
}
