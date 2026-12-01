// TEMPORARY READ-ONLY HTTP REPRO. Deleted after use.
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
const exchanged = await exchange.json();
if (!exchanged.refreshToken) { console.log("TOKEN EXCHANGE FAILED", JSON.stringify(exchanged).slice(0, 300)); process.exit(0); }
const secure = await fetch(`https://securetoken.googleapis.com/v1/token?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: exchanged.refreshToken }),
});
const tokens = await secure.json();
if (!tokens.id_token) { console.log("SECURE TOKEN EXCHANGE FAILED", JSON.stringify(tokens).slice(0, 300)); process.exit(0); }
tokens.idToken = tokens.id_token;

const url = "http://localhost:3000/api/advertising/campaigns?accountId=act_1186557530328060&type=campaigns&status=all&search=&range=last_30d";
const res = await fetch(url, { headers: { authorization: `Bearer ${tokens.idToken}` }, signal: AbortSignal.timeout(120000) });
const text = await res.text();
let parsed;
try { parsed = JSON.parse(text); } catch { parsed = { raw: text.slice(0, 300) }; }
console.log(JSON.stringify({
  status: res.status,
  success: parsed.success,
  message: parsed.message,
  errorType: parsed.errorType,
  account: parsed.account,
  summary: parsed.summary,
  campaignCount: parsed.campaigns?.length,
  raw: parsed.raw,
}, null, 2));
process.exit(0);
