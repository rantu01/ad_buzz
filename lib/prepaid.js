// Pure, dependency-free parser for Meta `funding_source_details` (shape
// varies by account / permission; Meta does not document a single balance
// sub-field). Imported by lib/metaApiService.js (which re-exports it,
// preserving existing contracts) and directly by tests.
//
// Returns { value: number|null, status: "available"|"unavailable", raw }.
// Monetary convention follows the rest of the Graph API: integer values are
// minor currency units (÷100); decimal strings are major units as-is.

// NOTE on prepaid Funds mapping (Payment & Billing → Funds):
// - Top-level `balance` is documented by Meta as "Bill amount due", NOT the
//   prepaid "Available funds" shown in the Billing UI (community-confirmed
//   mismatch). The Funds value lives in `funding_source_details` (requires
//   MANAGE task permission on the ad account; STORED_BALANCE type = 20).

const MAX_PARSE_DEPTH = 8;

function unavailable(raw = null) {
  return { value: null, status: "unavailable", raw };
}

function safeRaw(value) {
  try {
    const raw = typeof value === "string" ? value : JSON.stringify(value);
    return typeof raw === "string" ? raw.slice(0, 500) : null;
  } catch {
    return "[unserializable funding_source_details]";
  }
}

function toDollars(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    return Number.isInteger(raw) ? raw / 100 : raw;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  return /[.,]/.test(trimmed) ? n : n / 100;
}

function parseValue(value, depth) {
  if (value == null) return unavailable();
  if (depth > MAX_PARSE_DEPTH) return unavailable(safeRaw(value));

  if (typeof value === "number") {
    const amount = toDollars(value);
    return amount == null ? unavailable(safeRaw(value)) : { value: amount, status: "available", raw: null };
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return unavailable();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return parseValue(JSON.parse(trimmed), depth + 1);
      } catch {
        return unavailable(trimmed.slice(0, 500));
      }
    }
    const amount = toDollars(trimmed);
    return amount == null
      ? unavailable(trimmed.slice(0, 500))
      : { value: amount, status: "available", raw: null };
  }

  if (Array.isArray(value)) {
    let malformedRaw = null;
    for (const item of value) {
      const parsed = parseValue(item, depth + 1);
      if (parsed.status === "available") return parsed;
      if (parsed.raw && !malformedRaw) malformedRaw = parsed.raw;
    }
    // Card/payment-method entries are valid funding sources, not parse errors.
    return unavailable(malformedRaw);
  }

  if (typeof value !== "object") return unavailable(safeRaw(value));

  const candidates = [
    value.balance, value.amount, value.funds, value.available_funds, value.availableFunds,
    value.prepaid_balance, value.prepaidBalance, value.stored_balance, value.storedBalance,
    value.current_balance, value.currentBalance,
  ];
  for (const candidate of candidates) {
    const amount = toDollars(candidate);
    if (amount != null) return { value: amount, status: "available", raw: null };
  }

  // Meta v22 commonly reports stored-balance funds as
  // {display_string:"Available balance ($1.92 USD)", type:20}.
  if (typeof value.display_string === "string") {
    const looksLikeFunds =
      value.type === 20 ||
      /balance|funds|available|prepaid|stored/i.test(value.display_string);
    if (looksLikeFunds) {
      const match = value.display_string.match(/\$?\s*([\d,]+(?:\.\d+)?)/);
      if (match) {
        const amount = Number(match[1].replace(/,/g, ""));
        if (Number.isFinite(amount)) return { value: amount, status: "available", raw: null };
      }
      return unavailable(safeRaw(value));
    }
    // A card such as {display_string:"VISA *4226",type:1} is valid but has
    // no prepaid funds balance. It must not be reported as malformed JSON.
    if (value.type != null) return unavailable();
  }

  for (const nestedValue of [value.funding_source, value.data]) {
    if (nestedValue == null) continue;
    const parsed = parseValue(nestedValue, depth + 1);
    if (parsed.status === "available") return parsed;
    if (parsed.raw) return parsed;
  }

  return unavailable(safeRaw(value));
}

export function parsePrepaidBalance(fundingSourceDetails) {
  return parseValue(fundingSourceDetails, 0);
}
