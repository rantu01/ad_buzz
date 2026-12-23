import { NextResponse } from "next/server";
import { requireInternalChatUser } from "@/lib/internalChatAuth";
import { getConversationForParticipant, createInternalMessage } from "@/lib/internalChatModel";
import { emitToUser } from "@/lib/sseManager";
import { createNotification } from "@/lib/notificationModel";

const ALLOWED_TYPES = new Set(["text", "image", "file", "voice"]);

export async function POST(request) {
  const auth = await requireInternalChatUser(request, "create");
  if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: "Invalid request" }, { status: 400 });
  }
  const conversationId = String(body.conversationId || "");
  const conv = await getConversationForParticipant(conversationId, auth.uid);
  if (!conv) return NextResponse.json({ success: false, message: "Conversation not found" }, { status: 404 });

  const isGroup = conv.type === "group";
  // Groups have no single receiver: every other member's unread counter is
  // incremented by the model's audienceUids path.
  const receiverId = isGroup ? null : conv.participants.find((uid) => uid !== auth.uid);
  const messageType = ALLOWED_TYPES.has(body.messageType) ? body.messageType : "text";
  const content = String(body.content || "").slice(0, 8000);
  const attachments = Array.isArray(body.attachments)
    ? body.attachments.filter((a) => a && typeof a.id === "string").slice(0, 10).map((a) => ({
        id: String(a.id),
        name: String(a.name || "file").slice(0, 200),
        size: Number(a.size) || 0,
        type: String(a.type || "application/octet-stream"),
      }))
    : [];

  if (!content.trim() && attachments.length === 0) {
    return NextResponse.json({ success: false, message: "Message is empty" }, { status: 400 });
  }

  try {
    // Snapshot comes from the conversation document: no extra user lookup.
    const senderSnapshot = {
      uid: auth.uid,
      displayName: auth.user.displayName || auth.user.email || "User",
      role: auth.role,
      avatar: auth.user.avatar || null,
    };
    const { message, conversation, duplicate } = await createInternalMessage({
      conversationId,
      senderId: auth.uid,
      receiverId,
      senderSnapshot,
      messageType,
      content,
      attachments,
      voiceMetadata: messageType === "voice" ? { duration: Number(body.voiceMetadata?.duration) || 0 } : null,
      clientId: body.clientId,
      replyToMessageId: body.replyToMessageId,
      audienceUids: isGroup ? conv.participants : null,
    });
    // Echo only once to both members; a retried send is not re-broadcast.
    if (!duplicate) {
      const payload = {
        conversationId,
        message,
        conversation: conversation || conv,
        system: "internal",
      };
      for (const uid of conv.participants) emitToUser(uid, "internal:message", payload);
      for (const participantUid of conv.participants.filter((uid) => uid !== auth.uid)) {
        const notification = await createNotification({
          uid: participantUid,
          role: "staff",
          type: "internal_chat_message",
          title: senderSnapshot.displayName,
          body: content.trim().slice(0, 120) || "Sent an internal chat message",
          link: "/admin/internal-chat",
          refType: "chat",
          refId: conversationId,
          dedupeKey: `internal_chat_message:${message.messageId}:${participantUid}`,
        });
        if (notification) emitToUser(participantUid, "notify", { notification });
      }
    }
    return NextResponse.json({ success: true, message, clientId: message.clientId || null, duplicate });
  } catch (error) {
    const status = error.code === "INVALID_REPLY" ? 400 : 500;
    return NextResponse.json({ success: false, message: error.message || "Could not send message" }, { status });
  }
}
