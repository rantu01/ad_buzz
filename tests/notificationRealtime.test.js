import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  CUSTOMER_NOTIFICATION_CATEGORIES,
  CUSTOMER_NOTIFICATION_TABS,
  notificationCategory,
  notificationCategoryLabel,
  categoryMongoFilter,
  isCustomerAllowedCategory,
  isCustomerAllowedNotification,
  customerAllowedMongoFilter,
} from "../lib/notificationCategories.js";

test("notification categories cover account and internal chat events", () => {
  assert.equal(notificationCategory({ refType: "ad_account", type: "ad_account_topup" }), "ad_account");
  assert.equal(notificationCategory({ refType: "chat", type: "internal_chat_message" }), "chat");
  assert.equal(notificationCategoryLabel({ refType: "ad_account" }), "Ad Accounts");
});

test("category Mongo filter uses fixed server-side fragments", () => {
  const filter = categoryMongoFilter("chat");
  assert.equal(Array.isArray(filter.$or), true);
  assert.equal(filter.$or[0].refType, "chat");
  assert.equal(categoryMongoFilter("malicious-input"), null);
});

test("customer notification system allows only the 5 permitted categories", () => {
  assert.deepEqual([...CUSTOMER_NOTIFICATION_CATEGORIES].sort(), [
    "chat",
    "deposit",
    "notice",
    "request",
    "ticket",
  ]);
  const tabKeys = CUSTOMER_NOTIFICATION_TABS.map((t) => t.key);
  assert.equal(tabKeys.includes("ad_account"), false);
  assert.deepEqual(tabKeys, ["all", "unread", "deposit", "ticket", "notice", "chat", "request"]);

  for (const cat of ["deposit", "ticket", "notice", "chat", "request"]) {
    assert.equal(isCustomerAllowedCategory(cat), true);
  }
  assert.equal(isCustomerAllowedCategory("ad_account"), false);
  assert.equal(isCustomerAllowedCategory("other"), false);
  assert.equal(isCustomerAllowedCategory(""), false);
});

test("isCustomerAllowedNotification permits only Deposit, Ticket Update, Notice, Live Chat, and Ad Account Request", () => {
  // Allowed 5 types
  assert.equal(isCustomerAllowedNotification({ refType: "deposit", type: "deposit_pending" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "deposit", type: "deposit_approved" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "deposit", type: "deposit_rejected" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "deposit", type: "deposit_refund_requested" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "deposit", type: "deposit_refund_approved" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "deposit", type: "deposit_refund_rejected" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "ticket", type: "ticket_reply" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "ticket", type: "ticket_stage" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "notice", type: "notice" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "chat", type: "chat_message" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "ad_account_request", type: "ad_account_request_approved" }), true);
  assert.equal(isCustomerAllowedNotification({ refType: "ad_account_request", type: "ad_account_request_more_info" }), true);

  // Excluded types
  assert.equal(isCustomerAllowedNotification({ refType: "ad_account", type: "ad_account_assigned" }), false);
  assert.equal(isCustomerAllowedNotification({ refType: "ad_account", type: "ad_account_unassigned" }), false);
  assert.equal(isCustomerAllowedNotification({ refType: "ad_account", type: "ad_account_topup" }), false);
  assert.equal(isCustomerAllowedNotification({ type: "ad_account_topup" }), false);
  assert.equal(isCustomerAllowedNotification({ refType: "chat", type: "internal_chat_message" }), false);
  assert.equal(isCustomerAllowedNotification({ type: "internal_chat_message" }), false);
  assert.equal(isCustomerAllowedNotification({ type: "meta_sync_error" }), false);
  assert.equal(isCustomerAllowedNotification(null), false);
});

test("customerAllowedMongoFilter restricts queries to the 5 allowed types and excludes internal chat and ad_account", () => {
  const filter = customerAllowedMongoFilter();
  assert.equal(Array.isArray(filter.$or), true);
  const serialized = JSON.stringify(filter);
  assert.equal(serialized.includes('"refType":"ad_account"'), false);
  assert.equal(serialized.includes('"^ad_account"'), false);
  // RegExp values serialize as {} in JSON, so inspect the actual clause.
  const internalChatExclusion = filter.$or.find(
    (clause) => clause.refType === "chat" && clause.type && clause.type.$not instanceof RegExp
  );
  assert.equal(Boolean(internalChatExclusion), true);
  assert.equal(internalChatExclusion.type.$not.source, "^internal_chat");
  assert.equal(filter.$or.some((clause) => clause.refType === "ad_account"), false);
});

test("ad account assignment and top-up routes do not create customer notifications", () => {
  const root = process.cwd();
  const assignSrc = fs.readFileSync(path.join(root, "app/api/admin/ad-accounts/assign/route.js"), "utf8");
  const adminTopupSrc = fs.readFileSync(path.join(root, "app/api/admin/ad-accounts/top-up/route.js"), "utf8");
  const userTopupSrc = fs.readFileSync(path.join(root, "app/api/user/ad-accounts/top-up/route.js"), "utf8");

  assert.equal(assignSrc.includes("createNotification"), false);
  assert.equal(adminTopupSrc.includes("createNotification"), false);
  assert.equal(userTopupSrc.includes('role: "customer"'), false);
  assert.equal(userTopupSrc.includes('role: "staff"'), true);
});
