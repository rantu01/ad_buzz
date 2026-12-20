import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_REFUND_AMOUNT,
  MAX_REFUND_PROOF_BYTES,
  PENDING_REFUND_STATUSES,
  REFUND_TYPES,
  computeAvailableRefundAmount,
  expandRefundStatusFilter,
  formatRefundRequestId,
  normalizeRefundType,
  parseRefundAmount,
  refundReasonLabel,
  roundMoney,
  sanitizeMultilineText,
  sanitizeSingleLineText,
  sumRefundAmounts,
  validateRefundProof,
} from "../lib/refundConstants.js";

const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const GIF89_BYTES = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00]);
const GIF87_BYTES = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x37, 0x61, 0x01, 0x00]);
const WEBP_BYTES = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
]);

describe("parseRefundAmount", () => {
  it("accepts valid numbers and decimal strings with up to 2 decimals", () => {
    assert.deepEqual(parseRefundAmount(10), { ok: true, amount: 10, cents: 1000 });
    assert.deepEqual(parseRefundAmount(0.01), { ok: true, amount: 0.01, cents: 1 });
    assert.deepEqual(parseRefundAmount(12.5), { ok: true, amount: 12.5, cents: 1250 });
    assert.deepEqual(parseRefundAmount(" 125.50 "), { ok: true, amount: 125.5, cents: 12550 });
    assert.deepEqual(parseRefundAmount("1.5"), { ok: true, amount: 1.5, cents: 150 });
    assert.deepEqual(parseRefundAmount("0.01"), { ok: true, amount: 0.01, cents: 1 });
    assert.deepEqual(parseRefundAmount(MAX_REFUND_AMOUNT), {
      ok: true,
      amount: MAX_REFUND_AMOUNT,
      cents: Math.round(MAX_REFUND_AMOUNT * 100),
    });
    assert.deepEqual(parseRefundAmount("999999999.99"), {
      ok: true,
      amount: 999999999.99,
      cents: 99999999999,
    });
  });

  it("rejects zero, negatives and non-finite numbers", () => {
    for (const input of [0, -5, -0.01, NaN, Infinity, -Infinity]) {
      const result = parseRefundAmount(input);
      assert.equal(result.ok, false, `expected ${String(input)} to be rejected`);
      assert.ok(result.message);
    }
  });

  it("rejects numbers with more than 2 decimal places", () => {
    const result = parseRefundAmount(10.123);
    assert.equal(result.ok, false);
    assert.match(result.message, /2 decimal places/);
  });

  it("rejects invalid or non-positive numeric strings", () => {
    for (const input of ["", "   ", "0", "0.00", "-10", "-0.5", "abc", "10abc", "1,000"]) {
      const result = parseRefundAmount(input);
      assert.equal(result.ok, false, `expected "${input}" to be rejected`);
    }
  });

  it("rejects scientific notation, exponent strings and malformed decimals", () => {
    for (const input of ["1e3", "1E3", "1e-2", "10.", ".5", "10.123", "1.2.3"]) {
      const result = parseRefundAmount(input);
      assert.equal(result.ok, false, `expected "${input}" to be rejected`);
    }
  });

  it("rejects amounts larger than the allowed maximum", () => {
    assert.equal(parseRefundAmount(1000000000).ok, false);
    assert.equal(parseRefundAmount("1000000000").ok, false);
    assert.equal(parseRefundAmount("1234567890.12").ok, false);
  });

  it("rejects non-number/non-string inputs", () => {
    for (const input of [null, undefined, true, false, {}, [], [10]]) {
      const result = parseRefundAmount(input);
      assert.equal(result.ok, false);
      assert.ok(result.message);
    }
  });
});

describe("available refund amount helpers", () => {
  it("subtracts pending claims from the wallet balance", () => {
    assert.equal(computeAvailableRefundAmount(100, 30), 70);
    assert.equal(computeAvailableRefundAmount("100.10", "0.05"), 100.05);
    assert.equal(computeAvailableRefundAmount(0.3, 0.1), 0.2);
  });

  it("never returns a negative available amount", () => {
    assert.equal(computeAvailableRefundAmount(50, 70), 0);
    assert.equal(computeAvailableRefundAmount(0, 10), 0);
    assert.equal(computeAvailableRefundAmount(-5, 0), 0);
  });

  it("treats invalid inputs as zero", () => {
    assert.equal(computeAvailableRefundAmount(undefined, 10), 0);
    assert.equal(computeAvailableRefundAmount(100, "not-a-number"), 100);
    assert.equal(computeAvailableRefundAmount(null, null), 0);
  });

  it("sums claim amounts in cents without float drift", () => {
    assert.equal(sumRefundAmounts([{ amount: 0.1 }, { amount: 0.2 }]), 0.3);
    assert.equal(sumRefundAmounts([{ amount: "10.55" }, { amount: 4.45 }]), 15);
    assert.equal(sumRefundAmounts([{ amount: null }, { amount: "bad" }, { amount: 5 }]), 5);
    assert.equal(sumRefundAmounts([]), 0);
    assert.equal(sumRefundAmounts(null), 0);
  });

  it("rounds money values to cents", () => {
    assert.equal(roundMoney(0.1 + 0.2), 0.3);
    assert.equal(roundMoney("12.345"), 12.35);
    assert.equal(roundMoney(Infinity), 0);
  });
});

describe("refund status and type helpers", () => {
  it("expands the pending filter to every open claim status", () => {
    const expanded = expandRefundStatusFilter("pending");
    assert.deepEqual(expanded, PENDING_REFUND_STATUSES);
    assert.deepEqual(expandRefundStatusFilter(" PENDING "), PENDING_REFUND_STATUSES);
    assert.notEqual(expanded, PENDING_REFUND_STATUSES);
  });

  it("maps under_review/in_review to both review statuses", () => {
    assert.deepEqual(expandRefundStatusFilter("under_review"), ["under_review", "in_review"]);
    assert.deepEqual(expandRefundStatusFilter("in_review"), ["under_review", "in_review"]);
  });

  it("maps approved and rejected filters and treats all/unknown as unfiltered", () => {
    assert.deepEqual(expandRefundStatusFilter("approved"), ["approved"]);
    assert.deepEqual(expandRefundStatusFilter("rejected"), ["rejected"]);
    assert.equal(expandRefundStatusFilter("all"), null);
    assert.equal(expandRefundStatusFilter(""), null);
    assert.equal(expandRefundStatusFilter(null), null);
    assert.equal(expandRefundStatusFilter("bogus"), null);
  });

  it("normalizes refund types and supports an optional default", () => {
    assert.equal(normalizeRefundType("wallet_balance"), REFUND_TYPES.WALLET_BALANCE);
    assert.equal(normalizeRefundType(" ONE_DEPOSIT "), REFUND_TYPES.ONE_DEPOSIT);
    assert.equal(normalizeRefundType("bogus"), null);
    assert.equal(normalizeRefundType("", { allowDefault: true }), REFUND_TYPES.WALLET_BALANCE);
    assert.equal(normalizeRefundType("", { allowDefault: false }), null);
  });

  it("formats sequential request IDs", () => {
    assert.equal(formatRefundRequestId(100001), "RF-100001");
    assert.equal(formatRefundRequestId(123), "RF-000123");
    assert.equal(formatRefundRequestId("100050"), "RF-100050");
    assert.equal(formatRefundRequestId(-1), "RF-000000");
    assert.equal(formatRefundRequestId("not-a-number"), "RF-000000");
  });

  it("resolves reason labels with a raw fallback", () => {
    assert.equal(refundReasonLabel("duplicate_payment"), "Duplicate payment");
    assert.equal(refundReasonLabel("custom text"), "custom text");
    assert.equal(refundReasonLabel(""), "");
    assert.equal(refundReasonLabel(null), "");
  });
});

describe("text sanitizers", () => {
  it("collapses control characters and whitespace in single-line text", () => {
    assert.equal(sanitizeSingleLineText("  hello\n\tworld  "), "hello world");
    assert.equal(sanitizeSingleLineText("abc\u0000def"), "abc def");
    assert.equal(sanitizeSingleLineText("abcdef", 3), "abc");
    assert.equal(sanitizeSingleLineText(123), "");
    assert.equal(sanitizeSingleLineText(null), "");
  });

  it("preserves line breaks while stripping control characters in multiline text", () => {
    assert.equal(sanitizeMultilineText("  line 1\r\nline 2  "), "line 1\nline 2");
    assert.equal(sanitizeMultilineText("a\u0000b\u0007c"), "abc");
    assert.equal(sanitizeMultilineText("abcdef", 4), "abcd");
    assert.equal(sanitizeMultilineText({}), "");
  });
});

describe("validateRefundProof", () => {
  it("accepts valid JPEG, PNG, GIF and WEBP images matching their declared MIME", () => {
    const cases = [
      { name: "receipt.jpg", type: "image/jpeg", buffer: JPEG_BYTES, ext: "jpg" },
      { name: "receipt.jpeg", type: "image/jpg", buffer: JPEG_BYTES, ext: "jpg" },
      { name: "proof.png", type: "image/png", buffer: PNG_BYTES, ext: "png" },
      { name: "proof.gif", type: "image/gif", buffer: GIF89_BYTES, ext: "gif" },
      { name: "proof2.gif", type: "image/gif", buffer: GIF87_BYTES, ext: "gif" },
      { name: "proof.webp", type: "image/webp", buffer: WEBP_BYTES, ext: "webp" },
    ];
    for (const item of cases) {
      const result = validateRefundProof(item);
      assert.equal(result.ok, true, `expected ${item.name} to be accepted`);
      assert.equal(result.ext, item.ext);
      assert.equal(result.size, item.buffer.length);
      assert.ok(result.name);
    }
  });

  it("normalizes the declared MIME type and strips directory components from the name", () => {
    const result = validateRefundProof({
      name: "C:\\Users\\admin\\Desktop\\payment.jpg",
      type: "IMAGE/JPG",
      buffer: JPEG_BYTES,
    });
    assert.equal(result.ok, true);
    assert.equal(result.type, "image/jpeg");
    assert.equal(result.name, "payment.jpg");
  });

  it("sanitizes unsafe characters in filenames and falls back when empty", () => {
    const unsafe = validateRefundProof({
      name: 'bad<name>:"|?*.png',
      type: "image/png",
      buffer: PNG_BYTES,
    });
    assert.equal(unsafe.ok, true);
    assert.equal(unsafe.name, "badname.png");

    const fallback = validateRefundProof({ name: "", type: "image/png", buffer: PNG_BYTES });
    assert.equal(fallback.ok, true);
    assert.equal(fallback.name, "payment-proof.png");
  });

  it("rejects unsupported or missing MIME types", () => {
    for (const type of ["image/svg+xml", "application/pdf", "text/plain", "", null]) {
      const result = validateRefundProof({ name: "file", type, buffer: PNG_BYTES });
      assert.equal(result.ok, false);
      assert.match(result.message, /JPG, PNG, WEBP or GIF/);
    }
  });

  it("rejects content that does not match the declared image type", () => {
    const result = validateRefundProof({ name: "fake.jpg", type: "image/jpeg", buffer: PNG_BYTES });
    assert.equal(result.ok, false);
    assert.match(result.message, /does not match/);
  });

  it("rejects empty, non-image and oversized buffers", () => {
    const empty = validateRefundProof({
      name: "empty.png",
      type: "image/png",
      buffer: new Uint8Array(0),
    });
    assert.equal(empty.ok, false);
    assert.match(empty.message, /empty/);

    const notImage = validateRefundProof({
      name: "script.png",
      type: "image/png",
      buffer: new TextEncoder().encode("<script>alert(1)</script>"),
    });
    assert.equal(notImage.ok, false);
    assert.match(notImage.message, /not a valid image/);

    const oversized = validateRefundProof({
      name: "huge.png",
      type: "image/png",
      buffer: { length: MAX_REFUND_PROOF_BYTES + 1 },
    });
    assert.equal(oversized.ok, false);
    assert.match(oversized.message, /10 MB/);
  });
});
