// Data access for the Advertising Management System.
//
// IMPORTANT: every write function in this file targets a NEW isolated
// collection (see NEW_COLLECTIONS). Existing collections are accessed through
// read-only helpers only. No migration, initialization or bulk destructive
// operation is performed here.

import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { initializeIndexes } from "@/lib/indexes";
import { ADV_DB_NAME, NEW_COLLECTIONS } from "./constants";

// The isolated advertising collections are created lazily by their first
// write. Build their indexes once per process (globalThis-guarded in
// lib/indexes.js) before any read so the first real query is index-backed.
async function collection(name) {
  await initializeIndexes();
  const client = await clientPromise;
  return client.db(ADV_DB_NAME).collection(name);
}

/* -------------------------------------------------------------------------
 * Read-only access to EXISTING collections (never written by this module)
 * ---------------------------------------------------------------------- */

export async function readCustomerAdAccounts(uid) {
  if (!uid) return [];
  const client = await clientPromise;
  const db = client.db(ADV_DB_NAME);
  // Assignment in the existing system is the `uid` field with no
  // unassignment marker. This is a pure read.
  return db.collection("adAccounts").find(
    { uid: String(uid), unassignedAt: null },
    {
      projection: {
        _id: 1, uid: 1, name: 1, accountId: 1, metaAccountId: 1,
        metaAccountName: 1, currency: 1, spendCap: 1, spent: 1,
        status: 1, syncStatus: 1, syncError: 1, lastSyncedAt: 1,
      },
    }
  ).toArray();
}

export async function readAllAdAccounts() {
  const client = await clientPromise;
  const db = client.db(ADV_DB_NAME);
  return db.collection("adAccounts").find(
    { unassignedAt: null },
    {
      projection: {
        _id: 1, uid: 1, email: 1, name: 1, accountId: 1, metaAccountId: 1,
        metaAccountName: 1, currency: 1, spendCap: 1, spent: 1, status: 1,
        assignedAt: 1, lastSyncedAt: 1, syncStatus: 1, syncError: 1,
      },
    }
  ).toArray();
}

export async function readMetaAdAccounts() {
  const client = await clientPromise;
  const db = client.db(ADV_DB_NAME);
  return db.collection("metaAdAccounts").find(
    {},
    {
      projection: {
        _id: 1, metaAccountId: 1, name: 1, currency: 1, balance: 1,
        spendCap: 1, amountSpent: 1, accountStatus: 1, disableReason: 1,
        prepaidBalance: 1, prepaidBalanceStatus: 1, isPrepayAccount: 1,
        importedAt: 1,
      },
    }
  ).toArray();
}

export async function readCustomerTopUps(uid, limit = 5) {
  if (!uid) return [];
  const client = await clientPromise;
  const db = client.db(ADV_DB_NAME);
  return db.collection("balanceLogs").find(
    { uid: String(uid), type: "ad_account_topup" },
    {
      projection: {
        _id: 1, uid: 1, amount: 1, description: 1, referenceId: 1,
        metadata: 1, createdAt: 1,
      },
    }
  ).sort({ createdAt: -1 }).limit(Math.min(Math.max(Number(limit) || 5, 1), 50)).toArray();
}

export async function countCustomerRequests(uid) {
  if (!uid) return [];
  const client = await clientPromise;
  const db = client.db(ADV_DB_NAME);
  const rows = await db.collection("adAccountRequests").aggregate([
    { $match: { customerId: String(uid) } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]).toArray();
  const out = { pending: 0, approved: 0, rejected: 0, other: 0 };
  for (const row of rows) {
    const key = Object.prototype.hasOwnProperty.call(out, row._id) ? row._id : "other";
    out[key] += Number(row.count || 0);
  }
  return out;
}

export async function countAllRequests() {
  const client = await clientPromise;
  const db = client.db(ADV_DB_NAME);
  const rows = await db.collection("adAccountRequests").aggregate([
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]).toArray();
  const out = { pending: 0, approved: 0, rejected: 0, other: 0 };
  for (const row of rows) {
    const key = Object.prototype.hasOwnProperty.call(out, row._id) ? row._id : "other";
    out[key] += Number(row.count || 0);
  }
  return out;
}

export async function readCustomerRequestSummaries(uid, limit = 8) {
  if (!uid) return [];
  const client = await clientPromise;
  const db = client.db(ADV_DB_NAME);
  return db.collection("adAccountRequests").find(
    { customerId: String(uid) },
    { projection: { _id: 1, platform: 1, adAccountName: 1, status: 1, createdAt: 1 } }
  ).sort({ createdAt: -1 }).limit(Math.min(Math.max(Number(limit) || 8, 1), 30)).toArray();
}

export async function findUsersByUids(uids) {
  const ids = [...new Set((uids || []).filter(Boolean).map(String))];
  if (!ids.length) return [];
  const client = await clientPromise;
  const db = client.db(ADV_DB_NAME);
  return db.collection("users").find(
    { uid: { $in: ids } },
    { projection: { _id: 1, uid: 1, email: 1, displayName: 1, role: 1, customId: 1 } }
  ).toArray();
}

export async function searchCustomers(query, limit = 30) {
  const q = String(query || "").trim();
  const client = await clientPromise;
  const db = client.db(ADV_DB_NAME);
  const filter = { role: "customer" };
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { displayName: { $regex: escaped, $options: "i" } },
      { email: { $regex: escaped, $options: "i" } },
      { uid: { $regex: escaped, $options: "i" } },
      { customId: { $regex: escaped, $options: "i" } },
    ];
  }
  return db.collection("users").find(filter, {
    projection: { _id: 1, uid: 1, email: 1, displayName: 1, customId: 1, role: 1 },
  }).sort({ displayName: 1 }).limit(Math.min(Math.max(Number(limit) || 30, 1), 100)).toArray();
}

/* -------------------------------------------------------------------------
 * Meta configuration is NOT stored here. The existing `metaSettings`
 * document written by /admin/meta-api is the single source of truth and is
 * accessed via lib/metaSettingsModel + lib/metaApiService (read only).
 * ---------------------------------------------------------------------- */

/* -------------------------------------------------------------------------
 * NEW isolated collection: response cache (live vs cached is always marked)
 * ---------------------------------------------------------------------- */

export async function getCachedEntry(key) {
  const col = await collection(NEW_COLLECTIONS.CACHE);
  return col.findOne({ _id: key });
}

// Cache entries populated by one bulk sync used to expire simultaneously,
// making every page fan out to Meta at the same instant (a thundering herd).
// A deterministic per-key jitter spreads expiry across the TTL window while
// keeping each key's TTL stable across refreshes and processes.
function jitteredTtl(key, ttlMs) {
  const ttl = Math.max(1, Number(ttlMs) || 0);
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const ratio = 0.75 + ((hash >>> 0) % 500) / 1000; // 0.75x .. 1.249x
  return Math.floor(ttl * ratio);
}

export async function setCachedEntry(key, payload, ttlMs) {
  const col = await collection(NEW_COLLECTIONS.CACHE);
  const now = new Date();
  await col.updateOne(
    { _id: key },
    {
      $set: {
        payload,
        fetchedAt: now,
        expiresAt: new Date(now.getTime() + jitteredTtl(key, ttlMs)),
        updatedAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );
}

export async function deleteCachedEntries(prefix) {
  const key = String(prefix || "");
  if (!key) return 0;
  const col = await collection(NEW_COLLECTIONS.CACHE);
  // Anchored regex can use the _id index, so a single deleteMany replaces the
  // old find-then-delete round trip. Escape the prefix: it is a key fragment,
  // and a raw "." would otherwise match unrelated cache keys.
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const result = await col.deleteMany({ _id: { $regex: `^${escaped}` } });
  return result.deletedCount || 0;
}

/* -------------------------------------------------------------------------
 * NEW isolated collection: customer -> ad account assignments
 * ---------------------------------------------------------------------- */

export async function getAdvertisingAssignments(filter = {}) {
  const col = await collection(NEW_COLLECTIONS.ASSIGNMENTS);
  return col.find(filter).sort({ createdAt: -1 }).toArray();
}

export async function getActiveAssignment(uid, metaAccountId) {
  const col = await collection(NEW_COLLECTIONS.ASSIGNMENTS);
  return col.findOne({ uid: String(uid), metaAccountId: String(metaAccountId), active: true });
}

export async function createAdvertisingAssignment({ uid, metaAccountId, accountName, assignedBy, assignedByName }) {
  const col = await collection(NEW_COLLECTIONS.ASSIGNMENTS);
  const existing = await col.findOne({ uid: String(uid), metaAccountId: String(metaAccountId) });
  if (existing) {
    await col.updateOne(
      { _id: existing._id },
      {
        $set: {
          active: true,
          accountName: accountName || existing.accountName || "",
          assignedBy: assignedBy || null,
          assignedByName: assignedByName || "",
          assignedAt: new Date(),
          unassignedAt: null,
          updatedAt: new Date(),
        },
      }
    );
    return col.findOne({ _id: existing._id });
  }
  const now = new Date();
  const doc = {
    uid: String(uid),
    metaAccountId: String(metaAccountId),
    accountName: accountName || "",
    active: true,
    assignedBy: assignedBy || null,
    assignedByName: assignedByName || "",
    assignedAt: now,
    unassignedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const result = await col.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function deactivateAdvertisingAssignment(id) {
  const col = await collection(NEW_COLLECTIONS.ASSIGNMENTS);
  if (!ObjectId.isValid(String(id))) return null;
  const result = await col.findOneAndUpdate(
    { _id: new ObjectId(String(id)) },
    { $set: { active: false, unassignedAt: new Date(), updatedAt: new Date() } },
    { returnDocument: "after" }
  );
  return result.value || null;
}

export async function deleteAdvertisingAssignment(id) {
  const col = await collection(NEW_COLLECTIONS.ASSIGNMENTS);
  if (!ObjectId.isValid(String(id))) return false;
  const result = await col.deleteOne({ _id: new ObjectId(String(id)) });
  return (result.deletedCount || 0) > 0;
}

/* -------------------------------------------------------------------------
 * NEW isolated collection: sync logs (never contains tokens or secrets)
 * ---------------------------------------------------------------------- */

export async function createAdvertisingSyncLog(entry) {
  const col = await collection(NEW_COLLECTIONS.SYNC_LOGS);
  const doc = {
    type: String(entry.type || "sync"),
    status: String(entry.status || "success"),
    scope: String(entry.scope || "global"),
    metaAccountId: entry.metaAccountId || null,
    uid: entry.uid || null,
    customerLabel: entry.customerLabel || "",
    recordsFetched: Number(entry.recordsFetched || 0),
    durationMs: Number(entry.durationMs || 0),
    error: entry.error ? String(entry.error).slice(0, 2000) : null,
    startedAt: entry.startedAt || new Date(),
    completedAt: entry.completedAt || new Date(),
    createdAt: new Date(),
  };
  const result = await col.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

export async function getAdvertisingSyncLogs({ type, status, metaAccountId, q, from, to, page = 1, limit = 20 } = {}) {
  const col = await collection(NEW_COLLECTIONS.SYNC_LOGS);
  const filter = {};
  if (type && type !== "all") filter.type = String(type);
  if (status && status !== "all") filter.status = String(status);
  if (metaAccountId && metaAccountId !== "all") filter.metaAccountId = String(metaAccountId);
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }
  if (q) {
    const escaped = String(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { scope: { $regex: escaped, $options: "i" } },
      { metaAccountId: { $regex: escaped, $options: "i" } },
      { customerLabel: { $regex: escaped, $options: "i" } },
    ];
  }
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const [total, logs] = await Promise.all([
    col.countDocuments(filter),
    col.find(filter).sort({ createdAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit).toArray(),
  ]);
  return { logs, total, page: safePage, limit: safeLimit, totalPages: Math.max(1, Math.ceil(total / safeLimit)) };
}

export async function getLastSuccessfulSync(scope) {
  const col = await collection(NEW_COLLECTIONS.SYNC_LOGS);
  const filter = { status: "success" };
  if (scope) filter.scope = String(scope);
  return col.findOne(filter, { sort: { completedAt: -1 } });
}

/* -------------------------------------------------------------------------
 * NEW isolated collection: settings (does NOT touch site_settings)
 * ---------------------------------------------------------------------- */

export async function getAdvertisingSettings() {
  const col = await collection(NEW_COLLECTIONS.SETTINGS);
  return col.findOne({ _id: "global" });
}

export async function saveAdvertisingSettings(patch) {
  const col = await collection(NEW_COLLECTIONS.SETTINGS);
  await col.updateOne(
    { _id: "global" },
    { $set: { ...patch, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true }
  );
  return getAdvertisingSettings();
}
