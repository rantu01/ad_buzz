import { createHmac, timingSafeEqual } from "crypto";

// Meta webhook request verification (shared by the webhook route and tests).
// Signature header: `X-Hub-Signature-256: sha256=<hex hmac of raw body>`.

export function verifyWebhookSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) return false;
  if (!signatureHeader) return false;
  const sig = String(signatureHeader).replace(/^sha256=/, "");
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  try {
    const a = Buffer.from(sig, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

// Meta sends hub.mode=subscribe&hub.verify_token=<tok>&hub.challenge=<str> on GET.
export function isValidVerifyChallenge({ mode, token, challenge }, verifyToken) {
  if (mode !== "subscribe" || !challenge) return false;
  if (!verifyToken) return false;
  const a = Buffer.from(String(token || ""), "utf8");
  const b = Buffer.from(String(verifyToken), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
