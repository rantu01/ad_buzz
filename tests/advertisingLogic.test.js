// Pure unit tests for the Advertising Management System.
// No database connection, no network calls, no writes of any kind.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveDateRange, previousRange } from "../lib/advertising/dateRange.js";
import { classifyMetaError, toPublicError, MetaApiError } from "../lib/advertising/errors.js";
import { normalizeAccountId, metaAccountId, META_ACCOUNT_STATUS } from "../lib/advertising/constants.js";

describe("advertising date ranges", () => {
  it("resolves last_7d as a 7-day inclusive window", () => {
    const r = resolveDateRange({ range: "last_7d" });
    const days = Math.round((new Date(r.until) - new Date(r.since)) / 86400000) + 1;
    assert.equal(days, 7);
    assert.equal(r.preset, "last_7d");
  });

  it("accepts a valid custom range", () => {
    const r = resolveDateRange({ range: "custom", from: "2026-01-01", to: "2026-01-31" });
    assert.equal(r.since, "2026-01-01");
    assert.equal(r.until, "2026-01-31");
    assert.equal(r.preset, null);
  });

  it("rejects malformed and reversed custom ranges", () => {
    assert.throws(() => resolveDateRange({ range: "custom", from: "01-01-2026", to: "2026-01-31" }));
    assert.throws(() => resolveDateRange({ range: "custom", from: "2026-02-10", to: "2026-02-01" }));
  });

  it("computes an adjacent previous period", () => {
    const current = resolveDateRange({ range: "custom", from: "2026-03-10", to: "2026-03-16" });
    const prev = previousRange(current);
    assert.equal(prev.since, "2026-03-03");
    assert.equal(prev.until, "2026-03-09");
  });
});

describe("Meta error normalization", () => {
  it("classifies expired tokens without leaking the token", () => {
    const err = classifyMetaError({ error: { code: 190, message: "Error validating access token: Session has expired" } }, 401);
    assert.equal(err.type, "token_expired");
    assert.equal(err instanceof MetaApiError, true);
    assert.ok(!err.message.includes("access_token="));
  });

  it("classifies permission and rate limit errors", () => {
    assert.equal(classifyMetaError({ error: { code: 200, message: "Permission denied" } }, 403).type, "permission");
    assert.equal(classifyMetaError({ error: { code: 613, message: "Rate limit exceeded" } }, 400).type, "rate_limit");
  });

  it("redacts URLs from unexpected error messages", () => {
    const err = toPublicError(new Error("Failed https://graph.facebook.com/v22.0/me?access_token=SECRET_VALUE"));
    assert.ok(!err.message.includes("SECRET_VALUE"));
    assert.ok(!err.message.includes("graph.facebook.com"));
  });
});

describe("advertising identifiers and status metadata", () => {
  it("normalizes account ids and always prefixes for Meta", () => {
    assert.equal(normalizeAccountId("act_123456789"), "123456789");
    assert.equal(normalizeAccountId("1a2b3c"), "123");
    assert.equal(metaAccountId(" act_123 "), "act_123");
    assert.equal(metaAccountId(""), null);
  });

  it("maps known Meta status codes and never invents unknown ones", () => {
    assert.equal(META_ACCOUNT_STATUS[1].health, "healthy");
    assert.equal(META_ACCOUNT_STATUS[202].health, "at-risk");
    assert.equal(META_ACCOUNT_STATUS[9999], undefined);
  });
});
