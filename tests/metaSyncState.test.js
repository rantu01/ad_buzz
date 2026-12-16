import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fingerprintMetaAccount,
  diffMetaAccount,
  parseUsageHeader,
  usagePct,
  extractRegainAccessMs,
  backoffDelayMs,
  isRateLimitError,
  runWithReschedule,
  latestSyncTimestamp,
  consumeRateWindowSlot,
  stripAccessTokenFromUrl,
  verifyCampaignAccountMatch,
} from "../lib/syncMath.js";

const base = {
  name: "ADS_Test_550",
  accountStatus: 1,
  currency: "USD",
  balance: 49,
  spendCap: 209.25,
  amountSpent: 148.33,
  disableReason: null,
  prepaidBalance: null,
  isPrepayAccount: null,
};

describe("fingerprintMetaAccount", () => {
  it("is stable for identical input", () => {
    assert.equal(fingerprintMetaAccount(base), fingerprintMetaAccount({ ...base }));
  });

  it("changes when a watched field changes", () => {
    assert.notEqual(
      fingerprintMetaAccount(base),
      fingerprintMetaAccount({ ...base, name: "ADS_Renamed_550" })
    );
    assert.notEqual(
      fingerprintMetaAccount(base),
      fingerprintMetaAccount({ ...base, spendCap: 300 })
    );
  });

  it("ignores unwatched fields", () => {
    assert.equal(
      fingerprintMetaAccount(base),
      fingerprintMetaAccount({ ...base, importedAt: new Date(), extra: 1 })
    );
  });
});

describe("diffMetaAccount", () => {
  it("returns empty diff for unchanged values", () => {
    assert.deepEqual(diffMetaAccount(base, { ...base }), {});
  });

  it("detects rename, status, currency, cap and spent changes", () => {
    const changes = diffMetaAccount(base, {
      ...base,
      name: "New Name",
      accountStatus: 2,
      spendCap: 500,
      amountSpent: 100,
    });
    assert.deepEqual(Object.keys(changes).sort(), ["accountStatus", "amountSpent", "name", "spendCap"]);
  });

  it("treats sub-cent float noise as unchanged", () => {
    assert.deepEqual(diffMetaAccount(base, { ...base, spendCap: 209.2500001 }), {});
  });

  it("does not treat an unreadable prepaid sync (null) as a change over known funds", () => {
    const old = { ...base, prepaidBalance: 70.25 };
    assert.deepEqual(diffMetaAccount(old, { ...old, prepaidBalance: null }), {});
  });

  it("detects a real prepaid balance change", () => {
    const old = { ...base, prepaidBalance: 70.25 };
    const changes = diffMetaAccount(old, { ...old, prepaidBalance: 60 });
    assert.equal(changes.prepaidBalance, 60);
  });
});

describe("latestSyncTimestamp", () => {
  it("uses the newer successful sync timestamp across account snapshots", () => {
    const snapshotImport = new Date("2026-12-16T08:56:08.765Z");
    const accountSync = new Date("2026-12-16T18:41:02.261Z");
    assert.equal(latestSyncTimestamp(snapshotImport, accountSync), accountSync);
  });

  it("ignores missing and invalid timestamps", () => {
    const valid = "2026-12-16T18:41:02.261Z";
    assert.equal(latestSyncTimestamp(null, "not-a-date", valid), valid);
    assert.equal(latestSyncTimestamp(null, undefined), null);
  });
});

describe("scheduler recovery", () => {
  it("runWithReschedule always reschedules, even when the pass throws", async () => {
    let rescheduled = 0;
    await runWithReschedule(
      async () => { throw new Error("transient"); },
      () => { rescheduled++; }
    ).catch(() => {});
    assert.equal(rescheduled, 1, "reschedule must fire despite the throw");

    await runWithReschedule(async () => "ok", () => { rescheduled++; });
    assert.equal(rescheduled, 2, "reschedule must fire on success too");
  });
});

describe("rate-limit helpers", () => {
  it("parses usage headers and takes the max including x-business-use-case-usage", () => {
    const usage = parseUsageHeader('{"call_count": 40, "total_cputime": 75, "total_time": 20}');
    assert.equal(usagePct(usage), 75);
    const buc = parseUsageHeader('{"123456":[{"type":"ads_management","call_count":82,"total_cputime":15,"total_time":12,"estimated_time_to_regain_access":5}]}');
    assert.equal(usagePct(buc), 82);
    assert.equal(extractRegainAccessMs(buc), 5000);
    assert.equal(parseUsageHeader("not-json"), null);
    assert.equal(usagePct(null), 0);
  });

  it("backs off exponentially with a cap", () => {
    const d0 = backoffDelayMs(0);
    const d3 = backoffDelayMs(3);
    const d99 = backoffDelayMs(99);
    assert.ok(d0 >= 30000 && d0 < 40000, `d0=${d0}`);
    assert.ok(d3 > d0, `d3=${d3} should exceed d0=${d0}`);
    assert.ok(d99 <= 10 * 60 * 1000 + 5000, `d99=${d99}`);
  });

  it("detects rate-limit errors by code and message including Code 4 and 17", () => {
    assert.equal(isRateLimitError({ code: 4 }), true);
    assert.equal(isRateLimitError({ code: 17 }), true);
    assert.equal(isRateLimitError({ code: 32 }), true);
    assert.equal(isRateLimitError({ code: 613 }), true);
    assert.equal(isRateLimitError({ code: 80004 }), true);
    assert.equal(isRateLimitError({ code: "META_BACKOFF" }), true);
    assert.equal(isRateLimitError(new Error("Application request limit reached")), true);
    assert.equal(isRateLimitError(new Error("Too many calls, rate limit hit")), true);
    assert.equal(isRateLimitError(new Error("Permissions error")), false);
    assert.equal(isRateLimitError(null), false);
  });

  it("enforces sliding-window per-minute rate budget", () => {
    const now = 1_000_000;
    let stamps = [];
    for (let i = 0; i < 3; i++) {
      const slot = consumeRateWindowSlot(stamps, 3, now + i * 100, 60000);
      assert.equal(slot.allowed, true);
      stamps = slot.timestamps;
    }
    const blocked = consumeRateWindowSlot(stamps, 3, now + 500, 60000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterMs > 0);
    const expired = consumeRateWindowSlot(stamps, 3, now + 61000, 60000);
    assert.equal(expired.allowed, true);
    assert.equal(expired.timestamps.length, 1);
  });

  it("strips access_token query params cleanly without losing other params", () => {
    const cleaned = stripAccessTokenFromUrl("https://graph.facebook.com/v22.0/123/owned_ad_accounts?fields=id&limit=100&access_token=SECRET");
    assert.equal(cleaned.includes("access_token"), false);
    assert.equal(cleaned.includes("fields=id"), true);
    assert.equal(cleaned.includes("limit=100"), true);
  });

  it("validates campaign ownership against expected ad account", () => {
    assert.equal(verifyCampaignAccountMatch("1186557530328060", "act_1186557530328060"), true);
    assert.equal(verifyCampaignAccountMatch("act_1186557530328060", "1186557530328060"), true);
    assert.equal(verifyCampaignAccountMatch("999", "act_1186557530328060"), false);
    assert.equal(verifyCampaignAccountMatch("", "act_1186557530328060"), false);
  });
});
