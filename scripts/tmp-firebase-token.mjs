// TEMPORARY READ-ONLY DIAGNOSTIC. Deleted after use.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const admin = require("firebase-admin");
const fbAuth = require("firebase-admin/auth");
const firebaseAppMod = await import("firebase/app");
const firebaseAuthMod = await import("firebase/auth");
const norm = (s) => String(s || "").replace(/\\n/g, "\n").trim().replace(/^["']|["']$/g, "");
const UID = "4i04evyNXVUOtbeg6Nqk3tcBQNn1";
const app = admin.getApps().length ? admin.getApp() : admin.initializeApp({
  credential: admin.cert({
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey: norm(process.env.FIREBASE_ADMIN_PRIVATE_KEY),
  }),
});
const custom = await fbAuth.getAuth(app).createCustomToken(UID);
const clientApp = firebaseAppMod.initializeApp({
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
});
const auth = firebaseAuthMod.getAuth(clientApp);
await firebaseAuthMod.signInWithCustomToken(auth, custom);
const token = await auth.currentUser.getIdToken(true);
const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
console.log(JSON.stringify({ uid: payload.sub, iss: payload.iss, aud: payload.aud, exp: payload.exp, now: Math.floor(Date.now() / 1000), token: token.length }, null, 2));
await import("node:fs").then((fs) => fs.writeFileSync("scripts/tmp-token.txt", token));
process.exit(0);
