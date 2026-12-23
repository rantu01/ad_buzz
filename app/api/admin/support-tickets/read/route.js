import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import {
  markTicketsRead,
  markAllTicketsRead,
  getUnreadTicketState,
  getUnreadCountsByStage,
  getTicketStageTotals,
} from "@/lib/supportTicketModel";

// Mark tickets as seen for one staff member.
//   POST { uid, ticketIds: [...] } -> marks those tickets read
//   POST { uid, all: true }        -> marks all unresolved tickets read
// Responds with the fresh badge state so the UI reconciles immediately
// without a second round-trip.
export async function POST(request) {
  try {
    const body = await request.json();
    const { uid, ticketIds, all } = body;
    const auth = await requireAdminSection(request, "support_tickets", "read", "update support ticket read state", {
      legacyUid: uid,
    });
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    if (!uid) {
      return NextResponse.json({ success: false, message: "uid required" }, { status: 400 });
    }
    if (all) {
      await markAllTicketsRead(uid);
    } else if (Array.isArray(ticketIds) && ticketIds.length > 0) {
      await markTicketsRead(uid, ticketIds);
    }
    // These are fresh reads after the mark operations (whose order is
    // unchanged). They are independent, so fetch them concurrently.
    const [state, counts, totals] = await Promise.all([
      getUnreadTicketState(uid),
      getUnreadCountsByStage(uid),
      getTicketStageTotals(),
    ]);
    return NextResponse.json({ success: true, ...state, byStage: counts.byStage || {}, totalUnread: counts.total ?? state.unread ?? 0, stageTotals: totals.byStage || {}, totalTickets: totals.total || 0 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
