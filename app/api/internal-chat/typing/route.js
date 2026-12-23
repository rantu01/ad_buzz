import { NextResponse } from "next/server";
import { requireInternalChatUser } from "@/lib/internalChatAuth";
import { getConversationForParticipant } from "@/lib/internalChatModel";
import { emitToUser } from "@/lib/sseManager";

export async function POST(request) {
  const auth = await requireInternalChatUser(request, "create");
  if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: "Invalid request" }, { status: 400 });
  }
  const conv = await getConversationForParticipant(String(body.conversationId || ""), auth.uid);
  if (!conv) return NextResponse.json({ success: false, message: "Conversation not found" }, { status: 404 });

  const payload = {
    conversationId: conv.conversationId,
    uid: auth.uid,
    typing: Boolean(body.typing),
    system: "internal",
  };
  // Direct messages notify the peer; group messages notify all other members.
  for (const uid of conv.participants || []) {
    if (uid !== auth.uid) emitToUser(uid, "internal:typing", payload);
  }
  return NextResponse.json({ success: true });
}
