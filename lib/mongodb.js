import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;

if (!uri) {
  throw new Error("Please define the MONGODB_URI environment variable inside .env");
}

// Next.js evaluates route handlers from separate bundles in the same process.
// A module-level `clientPromise` would create one MongoClient (and one
// connection pool) per bundle. Keep the single connection promise on
// globalThis so every route in this process reuses the same pool. Connection
// behaviour, database selection and query semantics are unchanged.
if (!globalThis.__adBuzzMongoClientPromise) {
  globalThis.__adBuzzMongoClientPromise = new MongoClient(uri).connect();
}

export default globalThis.__adBuzzMongoClientPromise;
