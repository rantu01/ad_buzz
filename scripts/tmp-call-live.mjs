// TEMPORARY READ-ONLY HTTP REPRO. Deleted after use.
import { readFileSync } from "node:fs";
const token = readFileSync("scripts/tmp-token.txt", "utf8").trim();
const url = "http://localhost:3000/api/advertising/campaigns?accountId=act_1186557530328060&type=campaigns&status=all&search=&range=last_30d";
const res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(180000) });
const text = await res.text();
let parsed;
try { parsed = JSON.parse(text); } catch { parsed = { raw: text.slice(0, 400) }; }
console.log(JSON.stringify({
  status: res.status,
  success: parsed.success,
  message: parsed.message,
  errorType: parsed.errorType,
  account: parsed.account,
  summary: parsed.summary,
  campaignCount: parsed.campaigns?.length,
  firstCampaign: parsed.campaigns?.[0],
  raw: parsed.raw,
}, null, 2));
process.exit(0);
