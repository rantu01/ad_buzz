import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/apiAuth";
import {
  markNotificationsRead,
  markAllNotificationsRead,
  markNotificationsReadByRef,
  markNotificationsReadByTypes,
  countUnreadNotifications,
  countUnreadAdAccountRequestNotifications,
} from "@/lib/notificationModel";
import { isStaffRole } from "@/lib/permissions";
import { emitToUser } from "@/lib/sseManager";

// Mark notification logs as read for the authenticated user only.
//   POST { ids: [...] }                    -> marks those rows read
//   POST { all: true }                     -> marks every unread row read
//   POST { refType, refId }                -> marks rows for one referenced item read
//   POST { types: [...] }                  -> marks rows of those types read
// Responds with the fresh unread count so badges reconcile immediately.
export async function POST(request) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const body = await request.json();
    const { ids, all, refType, refId, types, scope } = body;
    const uid = auth.uid;
    const customerOnly = !isStaffRole(auth.role) || scope === "customer";
    if (all) {
      await markAllNotificationsRead(uid);
    } else if (refType && refId) {
      await markNotificationsReadByRef(uid, refType, refId);
    } else if (Array.isArray(types) && types.length > 0) {
      await markNotificationsReadByTypes(uid, types);
    } else if (Array.isArray(ids) && ids.length > 0) {
      await markNotificationsRead(uid, ids);
    }
    const [unread, requestUnread] = await Promise.all([
      countUnreadNotifications(uid, { customerOnly }),
      countUnreadAdAccountRequestNotifications(uid),
    ]);
    emitToUser(uid, "notification:read", {
      ids: Array.isArray(ids) ? ids.map(String) : [],
      all: Boolean(all),
      refType: refType || null,
      refId: refId ? String(refId) : null,
      types: Array.isArray(types) ? types : [],
      unread,
      requestUnread,
    });
    return NextResponse.json({ success: true, unread, requestUnread });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
