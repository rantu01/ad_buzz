// Shared notification taxonomy.
//
// Every notification row has a free-form `type` and an optional `refType`.
// This module is the single place that maps those values onto the sections
// shown in the bell dropdown and the notification history page, and onto the
// MongoDB filter used by GET /api/notifications. Keeping the mapping shared
// means a notification can never be filed under one category in the API and
// a different one in the UI.

export const CUSTOMER_NOTIFICATION_CATEGORIES = [
  "deposit",
  "ticket",
  "notice",
  "chat",
  "request",
];

export const CUSTOMER_NOTIFICATION_TABS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "deposit", label: "Deposits" },
  { key: "ticket", label: "Ticket Updates" },
  { key: "notice", label: "Notices" },
  { key: "chat", label: "Live Chat" },
  { key: "request", label: "Account Requests" },
];

export const NOTIFICATION_TABS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "ticket", label: "Tickets" },
  { key: "deposit", label: "Deposits" },
  { key: "request", label: "Requests" },
  { key: "chat", label: "Chat" },
  { key: "ad_account", label: "Ad Accounts" },
  { key: "notice", label: "Notices" },
];

export const CATEGORY_LABELS = {
  ticket: "Tickets",
  deposit: "Deposits",
  request: "Account Requests",
  chat: "Live Chat",
  ad_account: "Ad Accounts",
  notice: "Notices",
  other: "Updates",
};

// `refType` is authoritative (it drives deep links), but older rows may only
// have a `type`, so both are checked. Prefixes cover future sub-types such as
// ticket_stage / deposit_rejected / ad_account_request_info.
const CATEGORY_MATCHERS = {
  ticket: { refType: "ticket", prefixes: ["ticket"] },
  deposit: { refType: "deposit", prefixes: ["deposit"] },
  request: { refType: "ad_account_request", prefixes: ["ad_account_request"] },
  chat: { refType: "chat", prefixes: ["chat", "internal_chat"] },
  ad_account: { refType: "ad_account", prefixes: ["ad_account"] },
  notice: { refType: "notice", prefixes: ["notice"] },
};

export function notificationCategory(notification) {
  if (!notification) return "other";
  const refType = String(notification.refType || "");
  const type = String(notification.type || "");
  for (const [category, matcher] of Object.entries(CATEGORY_MATCHERS)) {
    if (refType === matcher.refType) return category;
    if (matcher.prefixes.some((prefix) => type.startsWith(prefix))) return category;
  }
  return "other";
}

export function notificationCategoryLabel(notification) {
  return CATEGORY_LABELS[notificationCategory(notification)] || CATEGORY_LABELS.other;
}

export function isNotificationCategory(key) {
  return Boolean(key && Object.prototype.hasOwnProperty.call(CATEGORY_MATCHERS, key));
}

export function isCustomerAllowedCategory(key) {
  return Boolean(key && CUSTOMER_NOTIFICATION_CATEGORIES.includes(key));
}

// Customers may only see Deposit, Ticket Update, Notice, Live Chat, and
// Ad Account Request notifications. Staff-only internal chat and ad_account
// assignment/top-up events are excluded from the customer notification system.
export function isCustomerAllowedNotification(notification) {
  if (!notification) return false;
  const type = String(notification.type || "");
  if (type.startsWith("internal_chat")) return false;
  return isCustomerAllowedCategory(notificationCategory(notification));
}

// Mongo fragment selecting one category. Uses only our own fixed prefixes, so
// no user input ever reaches the regular expression.
export function categoryMongoFilter(category) {
  if (!isNotificationCategory(category)) return null;
  const { refType, prefixes } = CATEGORY_MATCHERS[category];
  const clauses = [{ refType }, ...prefixes.map((prefix) => ({ type: { $regex: `^${prefix}` } }))];
  return { $or: clauses };
}

// Mongo fragment restricting queries/counts to the 5 customer-visible categories.
export function customerAllowedMongoFilter() {
  const clauses = [];
  for (const category of CUSTOMER_NOTIFICATION_CATEGORIES) {
    const { refType, prefixes } = CATEGORY_MATCHERS[category];
    if (category === "chat") {
      clauses.push({ refType, type: { $not: /^internal_chat/ } });
      clauses.push({ type: { $regex: "^chat" } });
    } else {
      clauses.push({ refType });
      for (const prefix of prefixes) {
        clauses.push({ type: { $regex: `^${prefix}` } });
      }
    }
  }
  return { $or: clauses };
}
