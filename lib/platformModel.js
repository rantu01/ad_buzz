import clientPromise from "./mongodb";
import { ObjectId } from "mongodb";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";
const COLLECTION = "platforms";
const PLATFORM_LOGOS_COLLECTION = "platformLogos";

// ---------------------------------------------------------------------------
// Platform logo storage (MongoDB-backed binary documents, same pattern used
// by support ticket attachments and refund proofs).
// ---------------------------------------------------------------------------

const PLATFORM_LOGO_ALLOWED_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
const PLATFORM_LOGO_MAX_BYTES = 2 * 1024 * 1024;

function detectImageMime(buffer) {
  if (!buffer || typeof buffer.length !== "number" || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x2a
  ) {
    return "image/png";
  }
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x39 || buffer[4] === 0x37) &&
    buffer[5] === 0x61
  ) {
    return "image/gif";
  }
  return null;
}

function validatePlatformLogo({ name, type, buffer }) {
  const declaredType = String(type || "").trim().toLowerCase().replace("image/jpg", "image/jpeg");
  const allowed = PLATFORM_LOGO_ALLOWED_TYPES[declaredType];
  if (!allowed) {
    return { ok: false, message: "Logo must be a JPG, PNG, WEBP or GIF image." };
  }
  if (!buffer || typeof buffer.length !== "number" || buffer.length === 0) {
    return { ok: false, message: "The uploaded logo is empty." };
  }
  if (buffer.length > PLATFORM_LOGO_MAX_BYTES) {
    return { ok: false, message: "Logo image must be 2 MB or smaller." };
  }
  const detected = detectImageMime(buffer);
  if (!detected) {
    return { ok: false, message: "The uploaded file is not a valid image." };
  }
  if (detected !== declaredType) {
    return { ok: false, message: "The logo file content does not match its image type." };
  }
  const baseName =
    String(name || "platform-logo").split(/[\\/]/).pop().replace(/[<>:"|?*]/g, "") || `platform-logo.${allowed.ext}`;
  return { ok: true, name: baseName, type: declaredType, ext: allowed.ext, size: buffer.length };
}

export async function savePlatformLogo({ platformId, file, uploadedBy } = {}) {
  if (!file || typeof file.arrayBuffer !== "function") {
    const error = new Error("The uploaded logo is empty.");
    error.status = 400;
    error.code = "PLATFORM_LOGO_INVALID";
    throw error;
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const check = validatePlatformLogo({
    name: file?.name,
    type: file?.type,
    buffer,
  });
  if (!check.ok) {
    const error = new Error(check.message);
    error.status = 400;
    error.code = "PLATFORM_LOGO_INVALID";
    throw error;
  }
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  const _id = new ObjectId();
  const now = new Date();
  await db.collection(PLATFORM_LOGOS_COLLECTION).insertOne({
    _id,
    platformId: String(platformId),
    name: check.name,
    size: check.size,
    type: check.type,
    ext: check.ext,
    data: buffer,
    uploadedAt: now,
    uploadedByUid: uploadedBy?.uid ? String(uploadedBy.uid) : null,
    uploadedByName: uploadedBy?.name || null,
  });
  return { id: String(_id), name: check.name, size: check.size, type: check.type, uploadedAt: now };
}

export async function getPlatformLogo(platformId) {
  const key = String(platformId || "").trim();
  if (!key) return null;
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  return db.collection(PLATFORM_LOGOS_COLLECTION).findOne({ platformId: key });
}

export async function deletePlatformLogo(platformId) {
  const key = String(platformId || "").trim();
  if (!key) return false;
  const client = await clientPromise;
  const db = client.db(DB_NAME);
  const result = await db.collection(PLATFORM_LOGOS_COLLECTION).deleteOne({ platformId: key });
  return (result.deletedCount || 0) > 0;
}

// The advertising platforms are managed by the existing platform module in
// the shared `ad_buzz` database (Level 2 /platforms). This module is the
// read-only bridge used by Ad Account Requests — options must never be
// hardcoded in the request form.

export async function getPlatformsCollection() {
  const client = await clientPromise;
  return client.db(DB_NAME).collection(COLLECTION);
}

function isActive(doc) {
  return String(doc?.status || "").trim().toLowerCase() === "active";
}

function normalize(doc) {
  const name = String(doc.platformName || doc.name || doc.label || "").trim();
  if (!name) return null;
  return {
    id: String(doc._id || doc.platformId || name),
    name,
    logo: doc.platformLogo || doc.logo || "",
    status: String(doc.status || "inactive").toLowerCase(),
  };
}

export async function getActivePlatforms() {
  const collection = await getPlatformsCollection();
  const docs = await collection.find({}).sort({ platformName: 1 }).toArray();
  return docs.filter(isActive).map(normalize).filter(Boolean);
}

export async function getAllPlatforms() {
  const collection = await getPlatformsCollection();
  const docs = await collection.find({}).sort({ platformName: 1 }).toArray();
  return docs.map(normalize).filter(Boolean);
}

export async function findActivePlatform(nameOrId) {
  const key = String(nameOrId || "").trim();
  if (!key) return null;
  const platforms = await getActivePlatforms();
  return platforms.find(
    (p) => p.name.toLowerCase() === key.toLowerCase() || p.id.toLowerCase() === key.toLowerCase()
  ) || null;
}
