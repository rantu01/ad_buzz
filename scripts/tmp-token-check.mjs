// TEMPORARY READ-ONLY DIAGNOSTIC. Deleted after use.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const admin = require("firebase-admin");
const fbAuth = require("firebase-admin/auth");
const norm = (s) => String(s || "").replace(/\\n/g, "\n").trim().replace(/^["']|["']$/g, "");
const app = admin.getApps().length ? admin.getApp() : admin.initializeApp({
  credential: admin.cert({
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey: norm(process.env.FIREBASE_ADMIN_PRIVATE_KEY),
  }),
});
const UID = "4i04evyNXVUOtbeg6Nqk3tcBQNn1";
const custom = await fbAuth.getAuth(app).createCustomToken(UID);
const exchange = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: custom }),
});
const tokens = await exchange.json();
console.log("admin project:", process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
console.log("client api key prefix:", String(process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "").slice(0, 8));
console.log("exchange http ok:", Boolean(tokens.idToken), "error:", tokens.error?.message || null);
if (tokens.idToken) {
  const payload = JSON.parse(Buffer.from(tokens.idToken.split(".")[1], "base64url").toString());
  console.log("token claims:", JSON.stringify({ aud: payload.aud, iss: payload.iss, sub: payload.sub, iat: payload.iat, exp: payload.exp, now: Math.floor(Date.now() / 1000) }));
  const decoded = await fbAuth.getAuth(app).verifyIdToken(tokens.idToken);
  console.log("local verify uid:", decoded.uid);
}
process.exit(0);
