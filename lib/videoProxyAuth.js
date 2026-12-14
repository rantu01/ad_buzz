import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const DEFAULT_TTL_MS = 60 * 60 * 1000;

function getProxySecret() {
  const base =
    process.env.VIDEO_PROXY_SECRET ||
    process.env.FIREBASE_ADMIN_PRIVATE_KEY ||
    process.env.MONGODB_URI ||
    (globalThis.__adBuzzVideoProxySecret ||= randomBytes(32).toString("hex"));
  return createHash("sha256").update(`adsbuzz-video-proxy:${base}`).digest();
}

export function signVideoProxyUrl(url, { ttlMs = DEFAULT_TTL_MS, scope = "customer", now = Date.now() } = {}) {
  if (!url) return null;
  const exp = Math.floor(Number(now) + Number(ttlMs || DEFAULT_TTL_MS));
  const payload = `${String(scope)}:${exp}:${String(url)}`;
  const sig = createHmac("sha256", getProxySecret()).update(payload).digest("hex");
  return { exp, sig };
}

export function verifyVideoProxySig(url, exp, sig, { scope = "customer", now = Date.now() } = {}) {
  if (!url || !sig) return false;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum <= now) return false;
  const expected = createHmac("sha256", getProxySecret())
    .update(`${String(scope)}:${Math.floor(expNum)}:${String(url)}`)
    .digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(String(sig), "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}
