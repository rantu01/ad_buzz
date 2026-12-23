import { NextResponse } from "next/server";
import { getConversationById, updateConversation, assignConversation, setConversationStatus } from "@/lib/chatModel";
import { requireChatStaff } from "@/lib/chatAuth";

export async function GET(request, { params }) {
  try {
    const { searchParams } = new URL(request.url);
    const uid = searchParams.get("uid");
    const { id } = await params;
    if (!uid) return NextResponse.json({ success: false, message: "uid required" }, { status: 400 });
    const auth = await requireChatStaff(request, "read", uid);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const conv = await getConversationById(id);
    if (!conv) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true, conversation: conv });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  try {
    const body = await request.json();
    const { uid, action, assignedStaffId, assignedStaffName, status } = body || {};
    const { id } = await params;
    if (!uid) return NextResponse.json({ success: false, message: "uid required" }, { status: 400 });
    const auth = await requireChatStaff(request, "update", uid);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    if (action === "assign") {
      const conv = await assignConversation(id, assignedStaffId, assignedStaffName);
      return NextResponse.json({ success: true, conversation: conv });
    }
    if (action === "status") {
      const conv = await setConversationStatus(id, status);
      return NextResponse.json({ success: true, conversation: conv });
    }
    // generic update
    const conv = await updateConversation(id, body.updates || {});
    return NextResponse.json({ success: true, conversation: conv });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
