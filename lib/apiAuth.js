import { getFirebaseAuth } from "@/lib/firebaseAdmin";
import { getUserByUid } from "@/lib/userModel";
import { getStoredRole } from "@/lib/roleModel";
import { hasPermission, isStaffRole } from "@/lib/permissions";

// Server-side authentication for the Ad Account Request module.
//
// The caller's identity is derived from the verified Firebase ID token and
// the database user record — never from a client-supplied uid, email or role.
// All new request endpoints go through these helpers.

function fail(status, message, details = {}) {
  return { ok: false, status, message, ...details };
}

export async function getAuthenticatedUser(request) {
  const header = request.headers?.get ? request.headers.get("authorization") : "";
  const match = /^Bearer\s+(.+)$/i.exec(String(header || "").trim());
  if (!match) {
    return fail(401, "Authentication required. Please sign in again.", {
      code: "AUTH_REQUIRED",
      source: "internal",
    });
  }

  const fbAuth = getFirebaseAuth();
  if (!fbAuth) {
    return fail(503, "Authentication service is unavailable. Please try again.", {
      code: "AUTH_UNAVAILABLE",
      source: "internal",
    });
  }

  let decoded;
  try {
    decoded = await fbAuth.verifyIdToken(match[1].trim());
  } catch {
    return fail(401, "Your session has expired. Please sign in again.", {
      code: "AUTH_SESSION_EXPIRED",
      source: "internal",
    });
  }
  if (!decoded?.uid) {
    return fail(401, "Invalid authentication token.", {
      code: "AUTH_INVALID_TOKEN",
      source: "internal",
    });
  }

  const user = await getUserByUid(decoded.uid);
  if (!user) {
    return fail(403, "Your account was not found.", {
      code: "AUTH_USER_NOT_FOUND",
      source: "internal",
    });
  }

  const role = user.role || "customer";
  const storedRole = await getStoredRole(role);
  const overrides =
    storedRole && Array.isArray(storedRole.permissions)
      ? { [role]: storedRole.permissions }
      : undefined;

  return { ok: true, uid: decoded.uid, user, role, overrides, token: decoded };
}

export async function requireCustomer(request) {
  return getAuthenticatedUser(request);
}

// Staff-only authorization. Admin/director keep their built-in full access;
// every other staff role must have at least one of the requested permissions
// saved in the shared roles collection (managed from /admin/roles).
//
// `permission` may be a single permission or an array of alternatives (used
// when several legitimate UI entry points map to the same action). It is
// deliberately required: calling requireAdmin without one used to deny every
// non-admin role with a misleading "manage ad account requests" message.
export async function requireAdmin(request, permission, actionLabel = "perform this action") {
  const requested = Array.isArray(permission) ? permission : [permission];
  const requiredPermissions = requested
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => value.trim());

  if (requested.length === 0 || requiredPermissions.length !== requested.length) {
    console.error("[apiAuth] requireAdmin called without a valid permission.", {
      url: request?.url,
      permission,
    });
    return fail(500, "Authorization is not configured for this action. Please contact an administrator.", {
      code: "AUTH_CONFIG_ERROR",
      source: "internal",
    });
  }

  const auth = await getAuthenticatedUser(request);
  if (!auth.ok) return auth;
  if (!isStaffRole(auth.role)) {
    return fail(403, "Admin access required.", {
      code: "STAFF_ACCESS_REQUIRED",
      source: "internal",
      requiredPermissions,
    });
  }

  const fullAccess = auth.role === "admin" || auth.role === "director";
  const allowed =
    fullAccess ||
    requiredPermissions.some((candidate) => hasPermission(auth.role, candidate, auth.overrides));

  if (!allowed) {
    return fail(403, `You do not have permission to ${actionLabel}.`, {
      code: "INTERNAL_PERMISSION_DENIED",
      source: "internal",
      requiredPermissions,
    });
  }

  return auth;
}
