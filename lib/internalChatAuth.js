import { getFirebaseAuth } from "./firebaseAdmin";
import { getUserByUid } from "./userModel";
import { getStoredRole } from "./roleModel";
import { hasSectionPermission, isStaffRole } from "./permissions";

// Authorization for internal chat. Identity still comes from the verified
// Firebase ID token (never a client-supplied uid), and the caller must be a
// staff user with the requested `internal_chat` section action. Legacy
// (pre-v2) staff roles get the documented full baseline for internal chat so
// existing staff keep access without a data migration.
const INTERNAL_CHAT_SECTION = "internal_chat";
const VALID_ACTIONS = ["read", "create", "update", "delete"];

export function canUseInternalChat(user, action = "read", overrides) {
  if (!user || !isStaffRole(user.role)) return false;
  if (!VALID_ACTIONS.includes(action)) return false;
  return hasSectionPermission(user.role, INTERNAL_CHAT_SECTION, action, overrides);
}

export async function roleOverridesFor(role) {
  const storedRole = await getStoredRole(role);
  return storedRole && Array.isArray(storedRole.permissions)
    ? { [role]: storedRole.permissions }
    : undefined;
}

export async function requireInternalChatUser(request, action = "read") {
  const header = request.headers?.get ? request.headers.get("authorization") : "";
  const match = /^Bearer\s+(.+)$/i.exec(String(header || "").trim());
  if (!match) return { ok: false, status: 401, message: "Authentication required. Please sign in again." };

  const fbAuth = getFirebaseAuth();
  if (!fbAuth) return { ok: false, status: 503, message: "Authentication service is unavailable. Please try again." };

  let decoded;
  try {
    decoded = await fbAuth.verifyIdToken(match[1].trim());
  } catch {
    return { ok: false, status: 401, message: "Your session has expired. Please sign in again." };
  }
  if (!decoded?.uid) return { ok: false, status: 401, message: "Invalid authentication token." };

  const user = await getUserByUid(decoded.uid);
  if (!user) return { ok: false, status: 403, message: "Your account was not found." };
  if (!isStaffRole(user.role)) return { ok: false, status: 403, message: "Staff access required." };

  const role = user.role;
  const overrides = await roleOverridesFor(role);
  if (!hasSectionPermission(role, INTERNAL_CHAT_SECTION, action, overrides)) {
    return {
      ok: false,
      status: 403,
      message: `You do not have permission to ${action} internal chat.`,
    };
  }

  return { ok: true, uid: decoded.uid, user, role, overrides, token: decoded };
}
