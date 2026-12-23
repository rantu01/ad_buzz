import { NextResponse } from "next/server";
import { getConversationById, getMessagesPage, createMessage, markRead, getUsersByUids, attachCurrentAvatars } from "@/lib/chatModel";
import { requireChatStaff } from "@/lib/chatAuth";
import { emitToUser, emitToChannel } from "@/lib/sseManager";
import { ROLE_LABELS } from "@/lib/rbacCatalog";
import { createNotification } from "@/lib/notificationModel";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const uid = searchParams.get("uid");
    const conversationId = searchParams.get("conversationId");
    const before = searchParams.get("before") || null;
    const limit = Number(searchParams.get("limit") || 40);
    if (!uid || !conversationId) return NextResponse.json({ success: false, message: "uid and conversationId required" }, { status: 400 });
    const auth = await requireChatStaff(request, "read", uid);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const conv = await getConversationById(conversationId);
    if (!conv) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
    const { messages, hasMore, nextCursor } = await getMessagesPage(conversationId, { before, limit });
    const users = await getUsersByUids(messages.map((message) => message.senderId));
    return NextResponse.json({ success: true, conversationId, messages: attachCurrentAvatars(messages, users), hasMore, nextCursor });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { uid, conversationId, content, messageType = "text", attachments = [], voiceMetadata = null, callMetadata = null, clientId = null, replyToMessageId = null } = body || {};
    if (!uid || !conversationId) return NextResponse.json({ success: false, message: "uid and conversationId required" }, { status: 400 });
    const auth = await requireChatStaff(request, "create", uid);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    const user = auth.user;
    const staffUid = auth.uid;
    const conv = await getConversationById(conversationId);
    if (!conv) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
    if (messageType === "text" && (!content || !String(content).trim())) {
      return NextResponse.json({ success: false, message: "Empty message" }, { status: 400 });
    }
    const roleLabel = (ROLE_LABELS && ROLE_LABELS[user.role]) || user.role;
    const msg = await createMessage({
      conversationId,
      senderId: staffUid,
      senderType: "staff",
      senderRole: user.role,
      senderNameSnapshot: user.displayName || user.email || "Staff",
      senderAvatar: user.avatar || null,
      messageType,
      content,
      attachments,
      voiceMetadata,
      callMetadata,
      clientId,
      replyToMessageId,
    });
    const payload = { conversationId, message: msg, conversation: msg._conversation || conv };
    if (!msg._duplicate) {
      // notify customer
      emitToUser(conv.customerId, "chat:message", payload);
      const notificationBody = String(content || "").trim().slice(0, 120) || (messageType === "voice" ? "Sent a voice message" : "Sent a chat message");
      const notification = await createNotification({
        uid: conv.customerId,
        role: "customer",
        type: "chat_message",
        title: user.displayName || user.email || "Support",
        body: notificationBody,
        link: "/user-dashboard/chat",
        refType: "chat",
        refId: conv.conversationId,
      });
      emitToUser(conv.customerId, "notify", { notification });
      // notify other staff
      emitToChannel("admin:chat", "chat:message", payload);
    }
    return NextResponse.json({ success: true, message: msg });
  } catch (error) {
    const status = error.code === "INVALID_REPLY" ? 400 : 500;
    return NextResponse.json({ success: false, message: error.message }, { status });
  }
}
