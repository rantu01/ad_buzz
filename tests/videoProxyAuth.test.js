import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { signVideoProxyUrl, verifyVideoProxySig } from "../lib/videoProxyAuth.js";

describe("videoProxyAuth", () => {
  const URL_A = "https://video.xx.fbcdn.net/v/t42.1790-2/sample.mp4";
  const URL_B = "https://video.xx.fbcdn.net/v/t42.1790-2/other.mp4";

  it("accepts a freshly signed URL with matching scope", () => {
    const now = 1_700_000_000_000;
    const { exp, sig } = signVideoProxyUrl(URL_A, { scope: "customer", ttlMs: 60_000, now });
    assert.equal(verifyVideoProxySig(URL_A, exp, sig, { scope: "customer", now: now + 1000 }), true);
  });

  it("rejects tampered URLs, mismatched scopes, missing signatures, and expired timestamps", () => {
    const now = 1_700_000_000_000;
    const { exp, sig } = signVideoProxyUrl(URL_A, { scope: "customer", ttlMs: 60_000, now });
    assert.equal(verifyVideoProxySig(URL_B, exp, sig, { scope: "customer", now: now + 1000 }), false);
    assert.equal(verifyVideoProxySig(URL_A, exp, sig, { scope: "admin", now: now + 1000 }), false);
    assert.equal(verifyVideoProxySig(URL_A, exp, sig, { scope: "customer", now: now + 61_000 }), false);
    assert.equal(verifyVideoProxySig(URL_A, exp, "", { scope: "customer", now: now + 1000 }), false);
  });
});
