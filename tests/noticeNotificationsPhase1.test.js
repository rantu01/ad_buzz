import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

test("global notice delivery creates persistent customer notice notifications and emits notify", () => {
  const delivery = read("lib/noticeDelivery.js");
  assert.match(delivery, /import\s*\{\s*getCustomerUids\s*\}\s*from\s*"\.\/userModel"/);
  assert.match(delivery, /const customerUids = await getCustomerUids\(\)/);
  assert.match(delivery, /createNotificationsForUids\(customerUids,\s*notificationPayload\)/);
  assert.match(delivery, /emitToUser\(uid,\s*"notify"/);
  assert.match(delivery, /emitToAll\("notice:published",\s*payload\)/);
  assert.match(delivery, /type:\s*"notice"/);
  assert.match(delivery, /refType:\s*"notice"/);
  assert.match(delivery, /role:\s*"customer"/);
  assert.match(delivery, /dedupeKey:\s*`notice:\$\{notice\._id\}`/);
});

test("notice delivery never creates customer notifications outside the allowed Notice type", () => {
  const delivery = read("lib/noticeDelivery.js");
  const customerCreates = delivery.match(/notificationPayload\s*=\s*noticeNotificationPayload\(notice\)/g) || [];
  assert.equal(customerCreates.length, 2, "both individual and global notice paths use the notice payload");
  const payloadBlock = delivery.slice(
    delivery.indexOf("function noticeNotificationPayload"),
    delivery.indexOf("function fallbackNotification")
  );
  assert.match(payloadBlock, /role:\s*"customer"/);
  assert.match(payloadBlock, /type:\s*"notice"/);
  assert.match(payloadBlock, /refType:\s*"notice"/);
  assert.equal((payloadBlock.match(/type:\s*"/g) || []).length, 1);
});

test("scheduled notice promotion handles MongoDB driver v7 direct document return", () => {
  const noticeModel = read("lib/noticeModel.js");
  const promoteBlock = noticeModel.slice(
    noticeModel.indexOf("export async function promoteScheduledNotice"),
    noticeModel.indexOf("export async function deleteDraftNotice")
  );
  assert.equal(promoteBlock.includes("return result.value || null"), false);
  assert.match(promoteBlock, /return result\?\.value \?\? result \?\? null/);
});

test("creditUserBalance returns the updated user with driver v7 direct document return", () => {
  const userModel = read("lib/userModel.js");
  assert.match(userModel, /export async function getCustomerUids\(except = \[\]\)/);
  assert.match(userModel, /find\(\{\s*role:\s*"customer"\s*\}/);
  assert.equal(userModel.includes("return result.value;"), false);
  assert.match(userModel, /return result\?\.value \?\? result \?\? null/);
});

test("customer dashboard uses the layout NoticeProvider instead of nesting a duplicate provider", () => {
  const page = read("app/user-dashboard/page.jsx");
  assert.equal(page.includes("import NoticeProvider"), false);
  assert.equal(page.includes("<NoticeProvider>"), false);
  assert.equal(page.includes("</NoticeProvider>"), false);
  assert.match(page, /import\s*\{\s*useNotices\s*\}\s*from\s*"@\/app\/Component\/Notices\/NoticeProvider"/);
  assert.match(read("app/user-dashboard/ClientLayout.js"), /<NoticeProvider>/);
});

test("published notices with a future effectiveAt stay visible to eligible customers", () => {
  const noticeModel = read("lib/noticeModel.js");
  const filterBlock = noticeModel.slice(
    noticeModel.indexOf("export function buildEligibilityFilter"),
    noticeModel.indexOf("function lookupRecipient")
  );
  assert.equal(filterBlock.includes("effectiveAt"), false);
  assert.match(filterBlock, /status:\s*"published"/);
  assert.match(filterBlock, /publishedAt:\s*\{/);
  assert.match(filterBlock, /expiresAt:\s*\{/);
  assert.match(filterBlock, /audienceType:\s*"individual"/);
});

test("reading or acknowledging a notice syncs its customer notification read state", () => {
  const delivery = read("lib/noticeDelivery.js");
  assert.match(delivery, /export async function syncNoticeNotificationRead/);
  assert.match(delivery, /markNotificationsReadByRef\(uid,\s*"notice",\s*String\(noticeId\)\)/);
  assert.match(delivery, /emitToUser\(String\(uid\),\s*"notification:read"/);
  assert.match(read("app/api/notices/[id]/route.js"), /syncNoticeNotificationRead\(auth\.uid,\s*notice\._id\)/);
  assert.match(read("app/api/notices/[id]/read/route.js"), /syncNoticeNotificationRead\(auth\.uid,\s*notice\._id\)/);
  assert.match(read("app/api/notices/[id]/acknowledge/route.js"), /syncNoticeNotificationRead\(auth\.uid,\s*notice\._id\)/);
});

test("admin notice PATCH preserves edited draft fields when publishing or scheduling", () => {
  const route = read("app/api/admin/notices/[id]/route.js");
  assert.match(route, /hasEditableDraftFields\(body\)/);
  assert.match(route, /prepareDraftFields\(body,\s*notice,\s*"published"\)/);
  assert.match(route, /prepareDraftFields\(body,\s*notice,\s*"scheduled"\)/);
});

test("customer dashboard notice widget stays above floating chat and deep-links notice notifications", () => {
  const dashboard = read("app/user-dashboard/page.jsx");
  assert.match(dashboard, /bottom-24 right-4 z-40 sm:bottom-24 sm:right-6/);
  assert.match(dashboard, /\/api\/notices\?needsAction=1&limit=5/);
  assert.match(read("app/user-dashboard/components/Topbar.jsx"), /ab_open_notice/);
  assert.match(read("app/user-dashboard/notifications/page.jsx"), /ab_open_notice/);
  assert.match(read("app/user-dashboard/notices/page.jsx"), /ab_open_notice/);
});
