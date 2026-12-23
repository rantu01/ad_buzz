import { NextResponse } from "next/server";
import { getConversationById, markRead } from "@/lib/chatModel";
import { requireChatStaff } from "@/lib/chatAuth";
import { emitToUser, emitToChannel } from "@/lib/sseManager";

export async function POST(request) {
  try {
    const body = await request.json();
    const { uid, conversationId } = body || {};
    if (!uid || !conversationId) return NextResponse.json({ success: false, message: "uid and conversationId required" }, { status: 400 });
    const auth = await requireChatStaff(request, "update", uid);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const conv = await getConversationById(conversationId);
    if (!conv) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
    await markRead(conversationId, auth.uid, "staff");
    emitToUser(conv.customerId, "chat:read", { conversationId, readerType: "staff" });
    emitToChannel("admin:chat", "chat:read", { conversationId, readerType: "staff" });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
