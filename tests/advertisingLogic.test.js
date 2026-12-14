// Pure unit tests for the Advertising Management System.
// No database connection, no network calls, no writes of any kind.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveDateRange, previousRange } from "../lib/advertising/dateRange.js";
import { classifyMetaError, toPublicError, MetaApiError, noteUsage, getBackoffRemaining } from "../lib/advertising/errors.js";
import { normalizeAccountId, metaAccountId, META_ACCOUNT_STATUS } from "../lib/advertising/constants.js";
import { toCreativePreview } from "../lib/advertising/creative.js";
import {
  getLedgerWindow,
  isRangeCoveredByLedger,
  canServeLedgerForRange,
  aggregateLedgerForAccounts,
  mergeIncrementalLedgerData,
} from "../lib/advertising/ledgerMath.js";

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

  it("classifies permission and rate limit errors including Code 4, 17, and BUC usage", () => {
    assert.equal(classifyMetaError({ error: { code: 200, message: "Permission denied" } }, 403).type, "permission");
    assert.equal(classifyMetaError({ error: { code: 4, message: "Application request limit reached" } }, 400).type, "rate_limit");
    assert.equal(classifyMetaError({ error: { code: 17, message: "User request limit reached" } }, 400).type, "rate_limit");
    assert.equal(classifyMetaError({ error: { code: 613, message: "Rate limit exceeded" } }, 400).type, "rate_limit");
    assert.equal(classifyMetaError({ error: { code: 80004, message: "Too many calls" } }, 400).type, "rate_limit");

    const headers = new Headers({
      "x-business-use-case-usage": JSON.stringify({
        "12345": [{ type: "ads_insights", call_count: 88, total_cputime: 10, total_time: 10 }],
      }),
    });
    const pct = noteUsage(headers, "test_buc_key");
    assert.equal(pct, 88);
    assert.ok(getBackoffRemaining("test_buc_key") > 0);
    globalThis.__adBuzzAdvBackoffState?.clear();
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

describe("ad creative preview mapping", () => {
  it("uses supplied Meta creative data and resolves dynamic creative image hashes", () => {
    const preview = toCreativePreview({
      ad: {
        id: "123",
        name: "Spring offer",
        effective_status: "ACTIVE",
        account_id: "456",
        preview_shareable_link: "https://fb.me/preview",
        adset: { name: "Retargeting", campaign: { name: "Spring" } },
      },
      creative: {
        id: "789",
        object_story_spec: {
          page_id: "321",
          link_data: {
            message: "A real offer",
            name: "Shop today",
            description: "Limited availability",
            call_to_action: { type: "SHOP_NOW", value: { link: "https://shop.example/path" } },
          },
        },
        asset_feed_spec: JSON.stringify({ images: [{ hash: "hash-1" }, { hash: "hash-2" }] }),
        effective_object_story_id: "321_654",
        instagram_permalink_url: "https://www.instagram.com/p/example/",
      },
      imageUrls: {
        "hash-1": "https://cdn.example/one.jpg",
        "hash-2": "https://cdn.example/two.jpg",
      },
      page: { name: "Example Page", picture: { data: { url: "https://cdn.example/profile.jpg" } } },
      instagram: { username: "example" },
    });

    assert.equal(preview.ad.campaignName, "Spring");
    assert.equal(preview.ad.adSetName, "Retargeting");
    assert.equal(preview.creative.format, "Dynamic creative");
    assert.equal(preview.creative.primaryText, "A real offer");
    assert.equal(preview.creative.callToAction, "Shop Now");
    assert.equal(preview.creative.media.length, 2);
    assert.equal(preview.creative.facebookPostUrl, "https://fb.me/preview");
    assert.equal(preview.creative.instagramUsername, "example");
  });

  it("omits unavailable fields and rejects unsafe media and destination URLs", () => {
    const preview = toCreativePreview({
      ad: { id: "123", name: "No asset" },
      creative: {
        id: "789",
        object_story_id: "321_654",
        image_url: "https://cdn.example/image.jpg?access_token=secret",
        link_url: "javascript:alert(1)",
      },
    });

    assert.equal(preview.creative.media[0].src, "https://cdn.example/image.jpg");
    assert.equal(preview.creative.destinationUrl, null);
    assert.equal(preview.creative.primaryText, null);
    assert.equal(preview.ad.campaignName, null);
    assert.equal(preview.creative.facebookPostUrl, null);
  });

  it("uses an available effective story when the creative has no story specification", () => {
    const preview = toCreativePreview({
      creative: { effective_object_story_id: "321_654" },
      storyPost: {
        message: "Post copy from Meta",
        full_picture: "https://cdn.example/post.jpg",
        permalink_url: "https://www.facebook.com/321_654",
      },
    });

    assert.equal(preview.creative.primaryText, "Post copy from Meta");
    assert.equal(preview.creative.media[0].src, "https://cdn.example/post.jpg");
    assert.equal(preview.creative.facebookPostUrl, null);
  });

  it("recognizes video media returned on an effective story", () => {
    const preview = toCreativePreview({
      creative: { effective_object_story_id: "321_654" },
      storyPost: {
        attachments: {
          data: [{
            media: {
              source: "https://video.example/ad.mp4",
              image: { src: "https://cdn.example/poster.jpg" },
            },
          }],
        },
      },
    });

    assert.equal(preview.creative.format, "Video");
    assert.deepEqual(preview.creative.media, [{
      type: "video",
      src: "https://video.example/ad.mp4",
      poster: "https://cdn.example/poster.jpg",
    }]);
  });

  it("identifies a carousel from story attachments rather than dynamic asset variations", () => {
    const preview = toCreativePreview({
      creative: {
        object_story_spec: {
          link_data: {
            child_attachments: [
              { image_url: "https://cdn.example/one.jpg" },
              { image_url: "https://cdn.example/two.jpg" },
            ],
          },
        },
      },
    });

    assert.equal(preview.creative.format, "Carousel");
    assert.equal(preview.creative.media.length, 2);
  });
});

describe("advertising daily ledger math", () => {
  it("computes ledger window covering Jan 1, last_90d, and last_month", () => {
    const janWin = getLedgerWindow(new Date("2026-01-15T10:00:00Z"));
    assert.equal(janWin.until, "2026-01-15");
    assert.ok(janWin.since <= "2025-10-18", "January window should reach back 90 days into previous year");

    const decWin = getLedgerWindow(new Date("2026-12-04T10:00:00Z"));
    assert.equal(decWin.since, "2026-01-01");
    assert.equal(decWin.until, "2026-12-04");
  });

  it("checks ledger coverage and midnight rollover tolerance", () => {
    const ledger = {
      coveredSince: "2026-01-01",
      coveredUntil: "2026-12-03",
      accounts: { 111: { d: {}, p: {}, c: 2 } },
    };
    assert.equal(isRangeCoveredByLedger(ledger, { since: "2026-11-01", until: "2026-12-03" }), true);
    assert.equal(isRangeCoveredByLedger(ledger, { since: "2026-11-01", until: "2026-12-04" }), false);
    assert.equal(
      canServeLedgerForRange(ledger, { key: "last_30d", since: "2026-11-05", until: "2026-12-04" }, new Date("2026-12-04T01:00:00Z")),
      true
    );
    assert.equal(
      canServeLedgerForRange(ledger, { key: "today", since: "2026-12-04", until: "2026-12-04" }, new Date("2026-12-04T01:00:00Z")),
      false
    );
  });

  it("aggregates spend, platforms, campaigns, and missing accounts accurately", () => {
    const ledger = {
      coveredSince: "2026-11-01",
      coveredUntil: "2026-12-04",
      accounts: {
        111: {
          d: { "2026-11-10": 10, "2026-12-01": 25.5, "2026-12-04": 4.5 },
          p: {
            "2026-11-10": { facebook: 10 },
            "2026-12-01": { facebook: 15.5, instagram: 10 },
            "2026-12-04": { instagram: 4.5 },
          },
          c: 12,
        },
        222: {
          d: { "2026-12-02": 20 },
          p: { "2026-12-02": { facebook: 20 } },
          c: null,
        },
      },
    };
    const accounts = [
      { metaAccountId: "act_111" },
      { metaAccountId: "act_222" },
      { metaAccountId: "act_333" },
    ];
    const agg = aggregateLedgerForAccounts(ledger, accounts, { since: "2026-12-01", until: "2026-12-04" });
    assert.equal(agg.totalSpend, 50);
    assert.equal(agg.accountSpends.get("111"), 30);
    assert.equal(agg.accountSpends.get("222"), 20);
    assert.deepEqual(agg.missingIds, ["333"]);
    assert.equal(agg.totalCampaigns, 12);
    assert.equal(agg.campaignAccountsQueried, 3);
    assert.equal(agg.campaignAccountsUnavailable, 2);
    assert.equal(agg.platforms[0].key, "facebook");
    assert.equal(agg.platforms[0].spend, 35.5);
    assert.equal(agg.platforms[1].key, "instagram");
    assert.equal(agg.platforms[1].spend, 14.5);
  });

  it("merges incremental date slices without losing earlier dates or campaign counts", () => {
    const prev = {
      coveredSince: "2026-01-01",
      coveredUntil: "2026-12-03",
      accounts: {
        111: {
          d: { "2026-11-20": 50, "2026-12-03": 10 },
          p: { "2026-11-20": { facebook: 50 }, "2026-12-03": { facebook: 10 } },
          c: 9,
          u: false,
        },
      },
    };
    const next = mergeIncrementalLedgerData(prev, {
      since: "2026-12-02",
      until: "2026-12-04",
      updates: {
        111: {
          d: { "2026-12-03": 12, "2026-12-04": 8 },
          p: { "2026-12-03": { facebook: 12 }, "2026-12-04": { instagram: 8 } },
        },
      },
    });
    assert.equal(next.coveredSince, "2026-01-01");
    assert.equal(next.coveredUntil, "2026-12-04");
    assert.equal(next.accounts["111"].d["2026-11-20"], 50);
    assert.equal(next.accounts["111"].d["2026-12-03"], 12);
    assert.equal(next.accounts["111"].d["2026-12-04"], 8);
    assert.equal(next.accounts["111"].c, 9);
  });
});
