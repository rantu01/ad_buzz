import test from "node:test";
import assert from "node:assert/strict";
import {
  notificationCategory,
  notificationCategoryLabel,
  categoryMongoFilter,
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
