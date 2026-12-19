// Notice delivery side-effects: persistent notification-log rows for the
// notice audience, live SSE pushes, and lazy promotion of scheduled notices.
// All delivery is best-effort — it never fails the notice mutation that
// triggered it.

import {
  countUnreadNotifications,
  createNotificationsForUids,
  markNotificationsReadByRef,
} from "./notificationModel";
import { emitToAll, emitToChannel, emitToUser } from "./sseManager";
import {
  createNoticeDocuments,
  getDueScheduledNoticeIds,
  promoteScheduledNotice,
} from "./noticeModel";
import { getCustomerUids } from "./userModel";

const CUSTOMER_LINK = "/user-dashboard/notices";

function shortBody(message = "") {
  return String(message || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
}

function livePayload(notice) {
  return {
    noticeId: String(notice._id),
    title: notice.title,
    type: notice.type,
    priority: notice.priority,
    requireAcknowledgement: Boolean(notice.requireAcknowledgement),
  };
}

function noticeNotificationPayload(notice) {
  return {
    role: "customer",
    type: "notice",
    title: notice.title,
    body: shortBody(notice.message),
    link: CUSTOMER_LINK,
    refType: "notice",
    refId: String(notice._id),
    // Dedupe per recipient so retries/races never create duplicate rows.
    dedupeKey: `notice:${notice._id}`,
  };
}

function fallbackNotification(notice, payload) {
  return {
    type: payload.type,
    title: payload.title,
    body: payload.body,
    link: payload.link,
    refType: payload.refType,
    refId: payload.refId,
  };
}

// Called after a notice becomes published. Both targeted and global notices
// create one persistent notification row per recipient (so the customer bell
// and notification history include the Notice category) and receive a live
// `notify` SSE push. Global notices also broadcast `notice:published` to the
// open customer panels' notice providers.
export async function notifyNoticePublished(notice, targetUids = []) {
  try {
    const payload = livePayload(notice);
    if (notice.audienceType === "individual") {
      const uids = Array.from(new Set((targetUids || []).map(String).filter(Boolean)));
      if (uids.length > 0) {
        const notificationPayload = noticeNotificationPayload(notice);
        const created = await createNotificationsForUids(uids, notificationPayload);
        const byUid = new Map(created.map((n) => [String(n.uid), n]));
        const fallback = fallbackNotification(notice, notificationPayload);
        for (const uid of uids) {
          emitToUser(uid, "notice:published", payload);
          emitToUser(uid, "notify", {
            notification: byUid.get(uid) || fallback,
          });
        }
      }
    } else {
      // Persistent rows for every customer. Isolated so a failure here still
      // allows the live `notice:published` broadcast below.
      try {
        const customerUids = await getCustomerUids();
        if (customerUids.length > 0) {
          const notificationPayload = noticeNotificationPayload(notice);
          const created = await createNotificationsForUids(customerUids, notificationPayload);
          const byUid = new Map(created.map((n) => [String(n.uid), n]));
          const fallback = fallbackNotification(notice, notificationPayload);
          for (const uid of customerUids) {
            emitToUser(uid, "notify", {
              notification: byUid.get(uid) || fallback,
            });
          }
        }
      } catch (error) {
        console.error("[notices] global notification fan-out failed:", error?.message || error);
      }
      emitToAll("notice:published", payload);
    }
    emitToChannel("admin:notices", "notice.updated", payload);
  } catch {
    // Delivery must never roll back publishing.
  }
}

export async function notifyNoticeUpdated(notice, event = "notice.updated") {
  try {
    const payload = livePayload(notice);
    emitToChannel("admin:notices", event, payload);
    if (notice.audienceType === "individual") {
      for (const uid of notice.targetCustomerIds || []) {
        emitToUser(String(uid), "notice:updated", payload);
      }
    } else {
      emitToAll("notice:updated", payload);
    }
  } catch {
    // best-effort
  }
}

// Keep the customer's notification bell & unread count in sync when they
// open or acknowledge a notice directly from NoticeModal or /notices.
export async function syncNoticeNotificationRead(uid, noticeId) {
  if (!uid || !noticeId) return;
  try {
    const modified = await markNotificationsReadByRef(uid, "notice", String(noticeId));
    if (modified > 0) {
      const unread = await countUnreadNotifications(uid, { customerOnly: true });
      emitToUser(String(uid), "notification:read", {
        refType: "notice",
        refId: String(noticeId),
        unread,
      });
    }
  } catch {
    // best-effort
  }
}

// Promote any scheduled notice whose publish time has arrived. Called from
// customer read endpoints, so scheduling works without an external cron.
export async function publishDueScheduledNotices() {
  try {
    const ids = await getDueScheduledNoticeIds();
    for (const id of ids) {
      const promoted = await promoteScheduledNotice(id);
      if (promoted) {
        if (promoted.audienceType === "individual" && promoted.targetCustomerIds?.length) {
          await createNoticeDocuments(promoted._id, promoted.targetCustomerIds);
        }
        await notifyNoticePublished(promoted, promoted.targetCustomerIds || []);
      }
    }
    return ids.length;
  } catch {
    return 0;
  }
}
