import clientPromise from "./mongodb";
import { ObjectId } from "mongodb";
import { initializeIndexes } from "./indexes";
import { ticketNeedsAttention } from "./ticketStages";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

async function getCollection() {
  await initializeIndexes();
  const client = await clientPromise;
  return client.db(DB_NAME).collection("supportTickets");
}

async function getNextTicketId() {
  const client = await clientPromise;
  const db = client.db(DB_NAME);

  await db.collection("counters").updateOne(
    { _id: "ticketId" },
    { $max: { seq: 202650000 } },
    { upsert: true }
  );

  const result = await db.collection("counters").findOneAndUpdate(
    { _id: "ticketId" },
    { $inc: { seq: 1 } },
    { returnDocument: "after" }
  );
  const counter = result.value || result;
  return `ADT${counter.seq}`;
}

export async function createTicket({ uid, email, customerName, subject, category, message, adAccounts, adAccountId, adAccountMetaId, adAccountName, attachments }) {
  const collection = await getCollection();
  const ticketId = await getNextTicketId();
  const normalizedAccounts = Array.isArray(adAccounts) && adAccounts.length > 0
    ? adAccounts
    : (adAccountId ? [{ accountId: adAccountId, metaAccountId: adAccountMetaId || null, name: adAccountName || null }] : []);
  const primary = normalizedAccounts[0] || {};
  const doc = {
    ticketId,
    uid,
    email,
    customerName: customerName || null,
    subject: (category || subject || "").trim() || subject || "General / Others",
    category: (category || subject || "").trim() || null,
    message,
    adAccounts: normalizedAccounts,
    adAccountId: primary.accountId || adAccountId || null,
    adAccountMetaId: primary.metaAccountId || adAccountMetaId || null,
    adAccountName: primary.name || adAccountName || null,
    attachments: Array.isArray(attachments) ? attachments : [],
    status: "open",
    replies: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    closedAt: null,
    lastActivityAt: new Date(),
  };
  const result = await collection.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function getTicketsByUid(uid) {
  const collection = await getCollection();
  return collection.find({ uid }).sort({ createdAt: -1 }).toArray();
}

// List rows exclude the heavy `replies` array (loaded on demand per
// ticket); everything else the table needs stays in the row.
const TICKET_LIST_PROJECTION = {
  ticketId: 1,
  uid: 1,
  email: 1,
  customerName: 1,
  subject: 1,
  category: 1,
  message: 1,
  adAccountId: 1,
  adAccountMetaId: 1,
  adAccountName: 1,
  adAccounts: 1,
  attachments: 1,
  status: 1,
  createdAt: 1,
  updatedAt: 1,
  lastActivityAt: 1,
  closedAt: 1,
};

export async function getAllTickets(statusFilter = null, searchTicketId = null, { page, limit, customer, email, subject, category, dateFrom, dateTo } = {}) {
  const collection = await getCollection();
  const filter = {};
  if (statusFilter) {
    filter.status = statusFilter === "support_agent_reply"
      ? { $in: ["support_agent_reply", "replied"] }
      : statusFilter;
  }
  if (searchTicketId) filter.ticketId = { $regex: searchTicketId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  if (customer) filter.$or = [{ customerName: { $regex: customer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }, { email: { $regex: customer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }];
  if (email) filter.email = { $regex: email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  if (subject) filter.subject = { $regex: subject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  if (category) filter.category = { $regex: category.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  if (dateFrom || dateTo) {
    filter.createdAt = {};
    if (dateFrom) filter.createdAt.$gte = new Date(dateFrom);
    if (dateTo) filter.createdAt.$lte = new Date(dateTo);
  }
  const usePaging = Number.isFinite(Number(page)) && Number.isFinite(Number(limit)) && Number(limit) > 0;
  const safePage = usePaging ? Math.max(1, Math.floor(Number(page))) : 1;
  const safeLimit = usePaging ? Math.min(Math.floor(Number(limit)), 200) : 0;

  const [total, tickets] = await Promise.all([
    collection.countDocuments(filter),
    collection.find(filter).project(TICKET_LIST_PROJECTION).sort({ createdAt: -1 })
      .skip(usePaging ? (safePage - 1) * safeLimit : 0)
      .limit(safeLimit)
      .toArray(),
  ]);

  if (!usePaging) return tickets;
  return { tickets, total, page: safePage, limit: safeLimit, totalPages: Math.max(1, Math.ceil(total / safeLimit)) };
}

export async function getTicketById(ticketId) {
  const collection = await getCollection();
  return collection.findOne({ _id: new ObjectId(ticketId) });
}

// Number of tickets still requiring staff attention (every status except
// closed). Drives the sidebar badge + notification counts so they always
// match the ticket list (which treats non-closed as open work).
export async function countAttentionTickets() {
  const collection = await getCollection();
  return collection.countDocuments({ status: { $ne: "closed" } });
}

// ---------------------------------------------------------------------------
// Per-admin read state.
//
// The badge shows *unread* tickets: unresolved tickets this admin has not
// seen yet. Read markers live in `supportTicketReads` ({ ticketId, uid })
// so every admin has independent state, refreshes recompute from the DB
// (never from client-side counters), and closing a ticket automatically
// drops it for everyone (status filter). A customer reply deletes the
// ticket's read markers so all staff are re-notified.
// ---------------------------------------------------------------------------
const READ_COLLECTION = "supportTicketReads";

// Share the one-time index build across route bundles in the same process.
const readIndexState = (globalThis.__adBuzzTicketReadIndex ||= { promise: null });
async function ensureTicketReadIndexes() {
  if (!readIndexState.promise) {
    readIndexState.promise = (async () => {
      const client = await clientPromise;
      await client
        .db(DB_NAME)
        .collection(READ_COLLECTION)
        .createIndex({ ticketId: 1, uid: 1 }, { unique: true, name: "ticket_reads_ticket_uid" });
      await client
        .db(DB_NAME)
        .collection(READ_COLLECTION)
        .createIndex({ uid: 1, ticketId: 1 }, { name: "ticket_reads_uid_ticket" });
    })().catch((error) => {
      readIndexState.promise = null;
      throw error;
    });
  }
  return readIndexState.promise;
}

async function getReadCollection() {
  const client = await clientPromise;
  await ensureTicketReadIndexes();
  return client.db(DB_NAME).collection(READ_COLLECTION);
}

// Single source of truth for the badge: { unread, pendingOpen, items }.
// `unread` = unresolved tickets with no read marker for `uid`.
// `pendingOpen` = all unresolved tickets (info only, never used for badge).
export async function getUnreadTicketState(uid, limit = 20) {
  const collection = await getCollection();
  if (!uid) {
    const pendingOpen = await collection.countDocuments({ status: { $ne: "closed" } });
    return { unread: pendingOpen, pendingOpen, items: [] };
  }

  await getReadCollection();
  const [result] = await collection.aggregate([
    { $match: { status: { $ne: "closed" } } },
    {
      $lookup: {
        from: READ_COLLECTION,
        let: { ticketId: { $toString: "$_id" } },
        pipeline: [{ $match: { $expr: { $and: [
          { $eq: ["$ticketId", "$$ticketId"] },
          { $eq: ["$uid", String(uid)] },
        ] } } }, { $limit: 1 }],
        as: "readMarker",
      },
    },
    { $match: { readMarker: { $size: 0 } } },
    {
      $facet: {
        totals: [{ $count: "unread" }],
        items: [
          { $sort: { createdAt: -1 } },
          { $limit: limit },
          { $project: { ticketId: 1, subject: 1, email: 1, status: 1, createdAt: 1 } },
        ],
      },
    },
  ]).toArray();
  const unread = result?.totals?.[0]?.unread || 0;
  const pendingOpen = await collection.countDocuments({ status: { $ne: "closed" } });
  return { unread, pendingOpen, items: result?.items || [] };
}

export async function markTicketsRead(uid, ticketIds) {
  if (!uid || !Array.isArray(ticketIds) || ticketIds.length === 0) return;
  const reads = await getReadCollection();
  await reads.bulkWrite(
    ticketIds.map((id) => ({
      updateOne: {
        filter: { ticketId: String(id), uid: String(uid) },
        update: { $set: { readAt: new Date() } },
        upsert: true,
      },
    })),
    { ordered: false }
  );
}

export async function markAllTicketsRead(uid) {
  if (!uid) return;
  const collection = await getCollection();
  const unresolved = await collection
    .find({ status: { $ne: "closed" } }, { projection: { _id: 1 } })
    .toArray();
  await markTicketsRead(uid, unresolved.map((d) => String(d._id)));
}

// Customer replied: everyone must see this ticket as unread again.
export async function clearTicketReads(ticketId) {
  if (!ticketId) return;
  const reads = await getReadCollection();
  await reads.deleteMany({ ticketId: String(ticketId) });
}

// Staff activity (reply / stage change): only the ticket OWNER becomes
// unread — other staff keep their own read state so they are not
// re-notified of a colleague's action.
export async function clearTicketReadsForUid(ticketId, uid) {
  if (!ticketId || !uid) return;
  const reads = await getReadCollection();
  await reads.deleteMany({ ticketId: String(ticketId), uid: String(uid) });
}

// Read-marker set for one user (staff or customer — markers are per uid).
// Used to attach per-ticket `unread` flags on list responses.
export async function getTicketReadSet(uid) {
  if (!uid) return new Set();
  const reads = await getReadCollection();
  const docs = await reads
    .find({ uid: String(uid) }, { projection: { ticketId: 1 } })
    .toArray();
  return new Set(docs.map((r) => String(r.ticketId)));
}

export function isTicketUnreadFor(ticket, readSet) {
  if (!ticket || !ticketNeedsAttention(ticket.status)) return false;
  return !readSet.has(String(ticket._id));
}

export function attachTicketUnread(tickets, readSet) {
  return (tickets || []).map((t) => ({ ...t, unread: isTicketUnreadFor(t, readSet) }));
}

// Sort unread tickets first, then newest first. Used by both the admin
// and customer lists so unread items always surface at the top even when
// newer read tickets exist.
export function sortTicketsUnreadFirst(tickets) {
  return (tickets || []).slice().sort((a, b) => {
    const au = a?.unread ? 1 : 0;
    const bu = b?.unread ? 1 : 0;
    if (au !== bu) return bu - au;
    const at = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bt = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
    return bt - at;
  });
}

// Per-stage unread breakdown for one viewer (staff or customer markers
// are per uid). Closed tickets are never unread, so their count is 0.
// Returns { total, byStage: { open, customer_reply, ... } }.
// Uses a single aggregation with $lookup on read markers instead of
// fetching all unresolved tickets into memory.
export async function getUnreadCountsByStage(uid) {
  if (!uid) return { total: 0, byStage: {} };
  const collection = await getCollection();
  const docs = await collection
    .aggregate([
      { $match: { status: { $ne: "closed" } } },
      {
        $lookup: {
          from: READ_COLLECTION,
          let: { ticketId: { $toString: "$_id" } },
          pipeline: [{ $match: { $expr: { $and: [
            { $eq: ["$ticketId", "$$ticketId"] },
            { $eq: ["$uid", String(uid)] },
          ] } } }, { $limit: 1 }],
          as: "readMarker",
        },
      },
      { $match: { readMarker: { $size: 0 } } },
      {
        $group: {
          _id: { $cond: [{ $eq: ["$status", "replied"] }, "support_agent_reply", "$status"] },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();
  const byStage = {};
  let total = 0;
  for (const d of docs) {
    const status = d._id;
    total += d.count;
    byStage[status] = (byStage[status] || 0) + d.count;
  }
  return { total, byStage };
}

export async function getUnreadTicketsPage(uid, statusFilter = null, searchTicketId = null, { page, limit } = {}) {
  const collection = await getCollection();
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const safeLimit = Math.min(Math.max(1, Math.floor(Number(limit) || 20)), 200);
  const match = { status: { $ne: "closed" } };
  if (statusFilter) {
    match.status = statusFilter === "support_agent_reply"
      ? { $in: ["support_agent_reply", "replied"] }
      : statusFilter;
  }
  if (searchTicketId) {
    match.ticketId = { $regex: searchTicketId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  }
  const readPipeline = [
    { $match: { $expr: { $and: [
      { $eq: ["$ticketId", "$$ticketId"] },
      { $eq: ["$uid", String(uid)] },
    ] } } },
    { $limit: 1 },
  ];
  const [result] = await collection.aggregate([
    { $match: match },
    { $lookup: { from: READ_COLLECTION, let: { ticketId: { $toString: "$_id" } }, pipeline: readPipeline, as: "readMarker" } },
    { $match: { readMarker: { $size: 0 } } },
    {
      $facet: {
        totals: [{ $count: "total" }],
        tickets: [
          { $sort: { createdAt: -1 } },
          { $skip: (safePage - 1) * safeLimit },
          { $limit: safeLimit },
          { $project: TICKET_LIST_PROJECTION },
        ],
      },
    },
  ]).toArray();
  const total = result?.totals?.[0]?.total || 0;
  return {
    tickets: (result?.tickets || []).map((ticket) => ({ ...ticket, unread: true })),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}

// Total ticket counts per stage (read + unread), matching exactly what
// each status tab displays. Legacy `replied` is normalized to
// `support_agent_reply` so counts and list filtering agree.
// Returns { total, byStage: { open, customer_reply, ... } }.
// Uses a single aggregation instead of fetching all tickets into memory.
export async function getTicketStageTotals() {
  const collection = await getCollection();
  const docs = await collection
    .aggregate([
      {
        $group: {
          _id: { $cond: [{ $eq: ["$status", "replied"] }, "support_agent_reply", { $ifNull: ["$status", "open"] }] },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();
  const byStage = {};
  let total = 0;
  for (const d of docs) {
    byStage[d._id] = d.count;
    total += d.count;
  }
  return { total, byStage };
}

export async function updateTicketStatus(ticketId, status) {
  const collection = await getCollection();
  // Normalize the legacy `replied` value going forward.
  const nextStatus = status === "replied" ? "support_agent_reply" : status;
  const update = { status: nextStatus, updatedAt: new Date(), lastActivityAt: new Date() };
  if (nextStatus === "closed") update.closedAt = new Date();
  return collection.findOneAndUpdate(
    { _id: new ObjectId(ticketId) },
    { $set: update },
    { returnDocument: "after" }
  );
}

export async function addTicketReply(ticketId, reply) {
  const collection = await getCollection();
  const replyDoc = {
    ...reply,
    createdAt: new Date(),
  };
  // Replies drive the stage automatically: staff replies move the ticket
  // to Support Agent Reply, customer replies to Customer Reply.
  const nextStatus = reply.role !== "customer" ? "support_agent_reply" : "customer_reply";
  const result = await collection.findOneAndUpdate(
    { _id: new ObjectId(ticketId) },
    {
      $push: { replies: replyDoc },
      $set: { updatedAt: new Date(), lastActivityAt: new Date(), status: nextStatus },
    },
    { returnDocument: "after" }
  );
  return result;
}

// ---------------------------------------------------------------------------
// Attachment storage (MongoDB-backed, separate from ticket documents).
// ---------------------------------------------------------------------------
const ATTACHMENTS_COLLECTION = "supportTicketAttachments";

export async function saveTicketAttachment({ uid, name, size, type, data }) {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  const { ObjectId } = await import("mongodb");
  const _id = new ObjectId();
  await db.collection(ATTACHMENTS_COLLECTION).insertOne({
    _id,
    uid: uid || null,
    name,
    size,
    type,
    data: Buffer.from(data),
    createdAt: new Date(),
  });
  return {
    id: String(_id),
    name,
    size,
    type,
    uploadedAt: new Date().toISOString(),
  };
}

export async function getTicketAttachment(id) {
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  const { ObjectId } = await import("mongodb");
  if (!ObjectId.isValid(id)) return null;
  return db.collection(ATTACHMENTS_COLLECTION).findOne({ _id: new ObjectId(id) });
}
