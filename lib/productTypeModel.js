import clientPromise from "./mongodb";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";
const COLLECTION = "productTypes";

function isActive(doc) {
  return String(doc?.status || "").trim().toLowerCase() === "active";
}

function normalize(doc) {
  const name = String(doc.name || "").trim();
  if (!name) return null;
  return {
    id: String(doc._id || name),
    name,
    status: String(doc.status || "inactive").toLowerCase(),
  };
}

export async function getAllProductTypes({ activeOnly = false } = {}) {
  const collection = await getCollection();
  const docs = await collection.find({}).sort({ name: 1 }).toArray();
  return docs.filter((doc) => !activeOnly || isActive(doc)).map(normalize).filter(Boolean);
}

export async function findProductType(nameOrId, { activeOnly = true } = {}) {
  const key = String(nameOrId || "").trim();
  if (!key) return null;
  const types = await getAllProductTypes({ activeOnly });
  return types.find(
    (t) => t.name.toLowerCase() === key.toLowerCase() || t.id.toLowerCase() === key.toLowerCase()
  ) || null;
}

export async function getCollection() {
  const client = await clientPromise;
  return client.db(DB_NAME).collection(COLLECTION);
}