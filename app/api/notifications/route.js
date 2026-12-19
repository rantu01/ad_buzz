import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/apiAuth";
import { getNotificationsByUid } from "@/lib/notificationModel";
import { isStaffRole } from "@/lib/permissions";

// Persistent notification log for the authenticated user only.
//   GET ?page=&limit=&unreadOnly=1 -> { notifications, total, unread, requestUnread, ... }
// - `notifications`: newest-first log rows (each with its own read flag).
// - `total`: rows matching the filter (drives pagination).
// - `unread`: count of ALL unread rows (drives badges; client never derives it).
export async function GET(request) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const { searchParams } = new URL(request.url);
    const page = searchParams.get("page");
    const limit = searchParams.get("limit");
    const unreadOnly = searchParams.get("unreadOnly") === "1" || searchParams.get("unreadOnly") === "true";
    const category = searchParams.get("category") || null;
    const scope = searchParams.get("scope");
    const customerOnly = !isStaffRole(auth.role) || scope === "customer";
    const result = await getNotificationsByUid(auth.uid, { page, limit, unreadOnly, category, customerOnly });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
