// TEMPORARY READ-ONLY DIAGNOSTIC. Deleted after use.
import { MongoClient } from "mongodb";
import { getCampaignView } from "../lib/advertising/service.js";
import { getCampaigns, getInsights } from "../lib/advertising/metaClient.js";
import { graphRequest } from "../lib/advertising/metaClient.js";

const ACCOUNT = "act_1186557530328060";
const UID = "4i04evyNXVUOtbeg6Nqk3tcBQNn1";

const client = new MongoClient(process.env.MONGODB_URI);
await client.connect();
const db = client.db(process.env.MONGODB_DB_NAME || "ad_buzz");
const settings = await db.collection("metaSettings").findOne({ _id: "global" });
const local = await db.collection("adAccounts").findOne({ metaAccountId: ACCOUNT });
await client.close();

console.log("LOCAL:", JSON.stringify({
  uid: local?.uid, unassignedAt: local?.unassignedAt, status: local?.status,
  metaAccountId: local?.metaAccountId, syncStatus: local?.syncStatus, syncError: local?.syncError,
}));

const range = { since: "2026-11-01", until: new Date().toISOString().slice(0, 10) };
const out = {};

try {
  const view = await getCampaignView({ uid: UID, accountId: ACCOUNT, rangeInput: {}, type: "campaigns", status: "all", search: "", refresh: false });
  out.view = { ok: view.ok, status: view.status, message: view.message, error: view.error, metaAvailable: view.metaAvailable, source: view.source, campaigns: view.campaigns?.length, summary: view.summary };
} catch (e) {
  out.view = { thrown: e.message, type: e.type, code: e.code, status: e.status };
}

try {
  const c = await getCampaigns(ACCOUNT, { maxPages: 2 });
  out.rawCampaigns = { count: c.length };
} catch (e) { out.rawCampaigns = { thrown: e.message, type: e.type, code: e.code, status: e.status }; }

try {
  const i = await getInsights({ accountId: ACCOUNT, level: "campaign", fields: "spend,impressions,clicks,reach,ctr,cpc,cpm,actions,action_values,purchase_roas", timeRange: range, maxPages: 3 });
  out.rawInsights = { count: i.length };
} catch (e) { out.rawInsights = { thrown: e.message, type: e.type, code: e.code, status: e.status }; }

try {
  const acct = await graphRequest(ACCOUNT, { params: { fields: "id,name,account_status,currency,balance,spend_cap,amount_spent,disable_reason,business_name,timezone_name,funding_source_details,is_prepay_account" } });
  out.accountMeta = { id: acct.id, name: acct.name, account_status: acct.account_status, hasFunding: "funding_source_details" in acct };
} catch (e) { out.accountMeta = { thrown: e.message, type: e.type, code: e.code, status: e.status }; }

console.log(JSON.stringify(out, null, 2));
process.exit(0);
