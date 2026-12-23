import { requireAdminSection } from "@/lib/apiAuth";

// Shared authorization for the Admin Live Chat API routes. The token (when
// present) is verified first; legacy callers that only pass ?uid=/body uid are
// still resolved via the server-side user record. Access is governed by the
// `live_chat` section CRUD actions.
export async function requireChatStaff(request, action, uidHint) {
  return requireAdminSection(request, "live_chat", action, `${action} live chat`, {
    legacyUid: uidHint || "",
  });
}
