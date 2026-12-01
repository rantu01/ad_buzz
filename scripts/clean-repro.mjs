import { readFileSync } from "node:fs";
const token = readFileSync("scripts/tmp-token.txt", "utf8").trim();
const { GET } = await import("../app/api/advertising/campaigns/route.js");
const url = "http://localhost/api/advertising/campaigns?accountId=act_1186557530328060&type=campaigns&status=all&search=&range=last_30d";
const req = new Request(url, { headers: { authorization: `Bearer ${token}` } });
try {
  const res = await GET(req);
  const text = await res.text();
  console.log("STATUS", res.status);
  console.log(text.slice(0, 500));
} catch (e) {
  console.log("THREW", e?.message);
  console.log(e?.stack);
}
process.exit(0);
