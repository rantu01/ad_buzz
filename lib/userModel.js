import clientPromise from "./mongodb";
import { getStoredRole } from "./roleModel";
import { hasPermission, isStaffRole } from "./permissions";
import { CUSTOMER_TYPE_BDT } from "./currency";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

async function getDb() {
  const client = await clientPromise;
  return client.db(DB_NAME);
}

async function getUsersCollection() {
  const db = await getDb();
  return db.collection("users");
}

const ID_PREFIX = "ADB5";

export async function getNextNumericId() {
  const db = await getDb();
  const result = await db.collection("counters").findOneAndUpdate(
    { _id: "userId" },
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true }
  );
  const counter = result.value || result;
  return counter.seq;
}

export function formatUserId(seq) {
  const num = Number(seq);
  if (!num || num < 1) return null;
  return `${ID_PREFIX}${String(num).padStart(4, "0")}`;
}

export async function getUserByUid(uid) {
  if (!uid) return null;

  const collection = await getUsersCollection();
  return collection.findOne({ uid }, { projection: { password: 0 } });
}

export async function updateUserByUid(uid, updates) {
  if (!uid) return null;

  const collection = await getUsersCollection();
  const result = await collection.updateOne(
    { uid },
    {
      $set: {
        ...updates,
        updatedAt: new Date(),
      },
    }
  );

  // A silent no-match previously returned success and wiped the UI's
  // confidence: report it so callers surface "not found" instead.
  if (result.matchedCount === 0) return null;

  return getUserByUid(uid);
}

export async function syncAuthenticatedUser({ uid, email, displayName = "", phoneNumber = "" }) {
  if (!uid || !email) {
    throw new Error("uid and email are required.");
  }

  const db = await getDb();
  const usersCollection = db.collection("users");
  const existingUser = await usersCollection.findOne({ uid });
  const now = new Date();

  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

  let numericId = existingUser?.numericId;
  if (!numericId) {
    numericId = await getNextNumericId();
  }

  const customId = formatUserId(numericId);

  // Firebase Auth rarely carries a display name / phone number (email +
  // password accounts have neither), so a login-time sync must NEVER blank
  // a name/phone the user saved via their profile. Only fill those fields
  // when the stored value is blank and the incoming value is real; email,
  // login timestamps and ids are always safe to refresh.
  const incomingName = typeof displayName === "string" ? displayName.trim() : "";
  const incomingPhone = typeof phoneNumber === "string" ? phoneNumber.trim() : "";

  const setFields = {
    email: normalizedEmail,
    accountStatus: existingUser?.accountStatus || "active",
    lastLoginAt: now,
    updatedAt: now,
    numericId,
    customId,
  };
  if (incomingName && !existingUser?.displayName) setFields.displayName = incomingName;
  if (incomingPhone && !existingUser?.phoneNumber) setFields.phoneNumber = incomingPhone;

  await usersCollection.updateOne(
    { uid },
    {
      $set: setFields,
      $setOnInsert: {
        displayName: incomingName,
        phoneNumber: incomingPhone,
        role: "customer",
        customerType: CUSTOMER_TYPE_BDT,
        availableBalance: 0,
        totalEarned: 0,
        groupName: "",
        createdAt: now,
      },
    },
    { upsert: true }
  );

  return getUserByUid(uid);
}

export async function creditUserBalance(uid, amount) {
  const collection = await getUsersCollection();
  const numericAmount = Number(amount || 0);

  const result = await collection.findOneAndUpdate(
    { uid },
    {
      $inc: {
        availableBalance: numericAmount,
        totalEarned: numericAmount > 0 ? numericAmount : 0,
      },
      $set: {
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" }
  );

  // MongoDB Node driver v6+ returns the document directly (v5 returned
  // `{ value }`). Support both shapes so callers always get the updated user.
  return result?.value ?? result ?? null;
}

export async function debitUserBalance(uid, amount) {
  return creditUserBalance(uid, -Math.abs(Number(amount || 0)));
}

export function canUserWithdraw(user) {
  if (!user) return false;
  if (user.accountStatus === "frozen") return false;
  return true;
}

// Uids of every customer account. Used to fan out persistent notifications
// for global notices. Excludes `uids` in `except` when provided.
export async function getCustomerUids(except = []) {
  const collection = await getUsersCollection();
  const excluded = new Set((except || []).filter(Boolean).map(String));
  const docs = await collection
    .find({ role: "customer" }, { projection: { uid: 1 } })
    .toArray();
  return docs.map((d) => d.uid).filter((uid) => uid && !excluded.has(String(uid)));
}

// Uids of every non-customer account (admin + all staff roles). Used to
// fan out persistent notifications for tickets/deposits. Excludes `uids`
// in `except` (e.g. the acting staff member) when provided.
export async function getStaffUids(except = []) {
  const collection = await getUsersCollection();
  const excluded = new Set((except || []).filter(Boolean).map(String));
  const docs = await collection
    .find({ role: { $ne: "customer" } }, { projection: { uid: 1 } })
    .toArray();
  return docs.map((d) => d.uid).filter((uid) => uid && !excluded.has(String(uid)));
}

export async function getStaffUidsForPermissions(permissions, except = []) {
  const required = Array.isArray(permissions) ? permissions : [permissions];
  const excluded = new Set((except || []).filter(Boolean).map(String));
  const collection = await getUsersCollection();
  const docs = await collection
    .find({ role: { $ne: "customer" } }, { projection: { uid: 1, role: 1 } })
    .toArray();
  const roles = [...new Set(docs.map((doc) => String(doc.role || "")).filter(Boolean))];
  const storedRoles = await Promise.all(roles.map(async (role) => [role, await getStoredRole(role)]));
  const permissionsByRole = new Map(storedRoles);

  return docs
    .filter((doc) => {
      const uid = String(doc.uid || "");
      const role = String(doc.role || "");
      if (!uid || excluded.has(uid) || !isStaffRole(role)) return false;
      if (role === "admin" || role === "director") return true;
      const storedRole = permissionsByRole.get(role);
      const overrides = Array.isArray(storedRole?.permissions)
        ? { [role]: storedRole.permissions }
        : undefined;
      return required.some((permission) => hasPermission(role, permission, overrides));
    })
    .map((doc) => String(doc.uid));
}
