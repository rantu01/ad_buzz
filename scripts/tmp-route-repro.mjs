// TEMPORARY READ-ONLY REPRO with current source. Deleted after use.
import { createRequire, Module } from "node:module";
import { readFileSync } from "node:fs";
globalThis.require = createRequire(import.meta.url);
Module.prototype.require = function (id) { return createRequire(import.meta.url)(id); };
const token = readFileSync("scripts/tmp-token.txt", "utf8").trim();
const { GET } = await import("../app/api/advertising/campaigns/route.js");
const url = "http://localhost/api/advertising/campaigns?accountId=act_1186557530328060&type=campaigns&status=all&search=&range=last_30d";
const req = new Request(url, { headers: { authorization: `Bearer ${token}` } });
try {
  const res = await GET(req);
  const text = await res.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = { raw: text.slice(0, 300) }; }
  console.log(JSON.stringify({ status: res.status, success: parsed.success, message: parsed.message, account: parsed.account, summary: parsed.summary, campaignCount: parsed.campaigns?.length, raw: parsed.raw }, null, 2));
} catch (e) {
  console.log("THREW", JSON.stringify({ message: e.message, stack: String(e.stack).split("\n").slice(0, 8) }, null, 2));
}
process.exit(0);
