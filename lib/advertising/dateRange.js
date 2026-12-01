// Pure date-range helpers for the Advertising module. No database access.

function isoDate(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

/** Resolve a supported preset or an explicit custom range (UTC, YYYY-MM-DD). */
export function resolveDateRange({ range = "last_30d", from, to } = {}) {
  const today = new Date();
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  const key = String(range || "last_30d");
  let since;
  let until = isoDate(today);

  switch (key) {
    case "today": since = until; break;
    case "yesterday": since = isoDate(addDays(today, -1)); until = since; break;
    case "last_7d": since = isoDate(addDays(today, -6)); break;
    case "last_14d": since = isoDate(addDays(today, -13)); break;
    case "last_30d": since = isoDate(addDays(today, -29)); break;
    case "last_90d": since = isoDate(addDays(today, -89)); break;
    case "this_month": since = isoDate(new Date(Date.UTC(y, m, 1))); break;
    case "last_month":
      since = isoDate(new Date(Date.UTC(y, m - 1, 1)));
      until = isoDate(new Date(Date.UTC(y, m, 0)));
      break;
    case "this_quarter": since = isoDate(new Date(Date.UTC(y, Math.floor(m / 3) * 3, 1))); break;
    case "this_year": since = isoDate(new Date(Date.UTC(y, 0, 1))); break;
    case "custom": {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(from || "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(to || ""))) {
        throw Object.assign(new Error("A valid custom date range (YYYY-MM-DD) is required."), { status: 400 });
      }
      since = String(from);
      until = String(to);
      if (since > until) throw Object.assign(new Error("Start date must be before end date."), { status: 400 });
      break;
    }
    default: since = isoDate(addDays(today, -29));
  }
  return { key, since, until, preset: key === "custom" ? null : key, label: key === "custom" ? `${since} – ${until}` : key.replace(/_/g, " ") };
}

export function previousRange(range) {
  const span = Math.round((new Date(range.until) - new Date(range.since)) / 86400000) + 1;
  return {
    ...range,
    since: isoDate(addDays(new Date(range.since), -span)),
    until: isoDate(addDays(new Date(range.until), -span)),
  };
}

export { isoDate, addDays };
