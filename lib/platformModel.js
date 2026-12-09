import clientPromise from "./mongodb";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";
const COLLECTION = "platforms";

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
