// Shared constants and pure helpers for the client refund claim workflow.
// Kept free of database imports so they can be unit-tested directly.

export const REFUND_TYPES = {
  WALLET_BALANCE: "wallet_balance",
  ONE_DEPOSIT: "one_deposit",
};

export const REFUND_TYPE_VALUES = Object.values(REFUND_TYPES);

export const REFUND_TYPE_LABELS = {
  [REFUND_TYPES.WALLET_BALANCE]: "Wallet Balance",
  [REFUND_TYPES.ONE_DEPOSIT]: "One Deposit",
};

export const REFUND_STATUSES = {
  PENDING: "pending",
  UNDER_REVIEW: "under_review",
  IN_REVIEW: "in_review",
  APPROVED: "approved",
  REJECTED: "rejected",
};

// Any claim in one of these statuses still holds a commitment against the
// client's wallet balance. Approving or rejecting removes the commitment.
export const PENDING_REFUND_STATUSES = [
  REFUND_STATUSES.PENDING,
  REFUND_STATUSES.UNDER_REVIEW,
  REFUND_STATUSES.IN_REVIEW,
];

export const REFUND_STATUS_LABELS = {
  [REFUND_STATUSES.PENDING]: "Pending",
  [REFUND_STATUSES.UNDER_REVIEW]: "Under Review",
  [REFUND_STATUSES.IN_REVIEW]: "Under Review",
  [REFUND_STATUSES.APPROVED]: "Approved",
  [REFUND_STATUSES.REJECTED]: "Rejected",
};

export const REFUND_REASON_OPTIONS = [
  { value: "service_not_satisfactory", label: "Service not satisfactory" },
  { value: "duplicate_payment", label: "Duplicate payment" },
  { value: "cancel_subscription", label: "Cancel subscription" },
  { value: "other", label: "Other" },
];

export const REFUND_REASON_LABELS = Object.fromEntries(
  REFUND_REASON_OPTIONS.map((option) => [option.value, option.label])
);

export const PLACEHOLDER_REFUND_REASON = "refund_dropdown_1";

export function refundReasonLabel(reason) {
  if (!reason) return "";
  return REFUND_REASON_LABELS[reason] || reason;
}

// Amount limits: up to 9 whole digits and 2 decimal places.
export const MAX_REFUND_INTEGER_DIGITS = 9;
export const MAX_REFUND_AMOUNT_CENTS = 99999999999;
export const MAX_REFUND_AMOUNT = MAX_REFUND_AMOUNT_CENTS / 100;
export const MIN_REFUND_AMOUNT_CENTS = 1;

const STRICT_AMOUNT_RE = /^\d{1,9}(\.\d{1,2})?$/;
const NUMERIC_AMOUNT_RE = /^-?(?:\d+\.?\d*|\.\d+)$/;

export const MAX_REFUND_REASON_LENGTH = 500;
export const MAX_ADMIN_NOTE_LENGTH = 1000;
export const MAX_REJECTION_REASON_LENGTH = 1000;
export const MAX_IDEMPOTENCY_KEY_LENGTH = 128;

// Payment proof constraints (admin approval requires one image).
export const MAX_REFUND_PROOF_BYTES = 10 * 1024 * 1024;
export const REFUND_PROOF_ALLOWED_TYPES = {
  "image/jpeg": { ext: "jpg", label: "JPG" },
  "image/png": { ext: "png", label: "PNG" },
  "image/webp": { ext: "webp", label: "WEBP" },
  "image/gif": { ext: "gif", label: "GIF" },
};

export function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function toCents(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100);
}

export function isPendingRefundStatus(status) {
  return PENDING_REFUND_STATUSES.includes(status);
}

export function normalizeRefundType(value, { allowDefault = false } = {}) {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!raw && allowDefault) return REFUND_TYPES.WALLET_BALANCE;
  if (REFUND_TYPE_VALUES.includes(raw)) return raw;
  return null;
}

// Maps a UI status filter to the list of raw statuses it represents.
// "pending" covers every open claim (pending / under_review / in_review).
// Returns null for "all"/empty/unknown filters.
export function expandRefundStatusFilter(status) {
  const raw = typeof status === "string" ? status.trim().toLowerCase() : "";
  if (!raw || raw === "all") return null;
  if (raw === "pending") return [...PENDING_REFUND_STATUSES];
  if (raw === "under_review" || raw === "in_review") {
    return [REFUND_STATUSES.UNDER_REVIEW, REFUND_STATUSES.IN_REVIEW];
  }
  if (raw === REFUND_STATUSES.APPROVED || raw === REFUND_STATUSES.REJECTED) {
    return [raw];
  }
  return null;
}

function parseFailure(message) {
  return { ok: false, message };
}

// Strictly parses a positive USD amount with at most two decimal places.
// Accepts numbers and plain decimal strings; rejects negatives, zero,
// scientific notation, NaN/Infinity, non-numeric text and extra decimals.
export function parseRefundAmount(input) {
  if (input === null || input === undefined) {
    return parseFailure("Refund amount is required.");
  }

  if (typeof input === "number") {
    if (!Number.isFinite(input)) {
      return parseFailure("Enter a valid numeric refund amount.");
    }
    if (input <= 0) {
      return parseFailure("Refund amount must be greater than 0.");
    }
    if (input > MAX_REFUND_AMOUNT) {
      return parseFailure("Refund amount is too large.");
    }
    const rawCents = input * 100;
    const cents = Math.round(rawCents);
    if (Math.abs(rawCents - cents) > 1e-6) {
      return parseFailure("Refund amount can have at most 2 decimal places.");
    }
    if (cents < MIN_REFUND_AMOUNT_CENTS) {
      return parseFailure("Refund amount must be at least 0.01.");
    }
    return { ok: true, amount: cents / 100, cents };
  }

  if (typeof input !== "string") {
    return parseFailure("Enter a valid numeric refund amount.");
  }

  const raw = input.trim();
  if (!raw) {
    return parseFailure("Refund amount is required.");
  }
  if (/[eE]/.test(raw)) {
    return parseFailure("Enter a refund amount without scientific notation.");
  }
  if (!NUMERIC_AMOUNT_RE.test(raw)) {
    return parseFailure("Enter a valid numeric refund amount.");
  }
  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) {
    return parseFailure("Enter a valid numeric refund amount.");
  }
  if (numeric <= 0) {
    return parseFailure("Refund amount must be greater than 0.");
  }
  if (!STRICT_AMOUNT_RE.test(raw)) {
    const decimalPart = raw.includes(".") ? raw.split(".")[1] : "";
    if (decimalPart.length > 2) {
      return parseFailure("Refund amount can have at most 2 decimal places.");
    }
    return parseFailure("Refund amount is too large.");
  }
  const cents = Math.round(numeric * 100);
  if (cents < MIN_REFUND_AMOUNT_CENTS) {
    return parseFailure("Refund amount must be at least 0.01.");
  }
  if (cents > MAX_REFUND_AMOUNT_CENTS) {
    return parseFailure("Refund amount is too large.");
  }
  return { ok: true, amount: cents / 100, cents };
}

// Available Refund Amount = Current Wallet Balance - Existing Pending/Under
// Review Refund Claims. Never negative.
export function computeAvailableRefundAmount(walletBalance, pendingAmount) {
  const wallet = Number.isFinite(Number(walletBalance)) ? Number(walletBalance) : 0;
  const pending = Number.isFinite(Number(pendingAmount)) ? Number(pendingAmount) : 0;
  const available = roundMoney(wallet - pending);
  return available > 0 ? available : 0;
}

export function sumRefundAmounts(claims) {
  if (!Array.isArray(claims)) return 0;
  return claims.reduce((total, claim) => {
    const cents = toCents(claim?.amount);
    return total + (Number.isFinite(cents) ? cents : 0);
  }, 0) / 100;
}

export function formatRefundRequestId(seq) {
  const num = Math.trunc(Number(seq));
  if (!Number.isFinite(num) || num < 0) return "RF-000000";
  return `RF-${String(num).padStart(6, "0")}`;
}

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function sanitizeSingleLineText(value, maxLength = 200) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function sanitizeMultilineText(value, maxLength = 1000) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maxLength);
}

function detectImageMime(buffer) {
  if (!buffer || buffer.length < 4) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 6 &&
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return "image/gif";
  }
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

// Validates the uploaded payment proof and returns normalized metadata.
export function validateRefundProof({ name, type, buffer }) {
  const declaredType = String(type || "").trim().toLowerCase().replace("image/jpg", "image/jpeg");
  const allowed = REFUND_PROOF_ALLOWED_TYPES[declaredType];
  if (!allowed) {
    return parseFailure("Payment proof must be a JPG, PNG, WEBP or GIF image.");
  }
  if (!buffer || typeof buffer.length !== "number" || buffer.length === 0) {
    return parseFailure("The uploaded payment proof is empty.");
  }
  if (buffer.length > MAX_REFUND_PROOF_BYTES) {
    return parseFailure("Payment proof image must be 10 MB or smaller.");
  }
  const detected = detectImageMime(buffer);
  if (!detected) {
    return parseFailure("The uploaded payment proof is not a valid image.");
  }
  if (detected !== declaredType) {
    return parseFailure("The payment proof file content does not match its image type.");
  }
  const baseName = sanitizeSingleLineText(
    String(name || "").split(/[\\/]/).pop(),
    150
  ).replace(/[<>:"|?*]/g, "") || `payment-proof.${allowed.ext}`;
  return {
    ok: true,
    name: baseName,
    type: declaredType,
    ext: allowed.ext,
    size: buffer.length,
  };
}
