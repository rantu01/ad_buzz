import { getFirebaseAuth } from "@/lib/firebaseAdmin";
import { getUserByUid } from "@/lib/userModel";
import { getStoredRole } from "@/lib/roleModel";
import {
  hasPermission,
  hasSectionPermission,
  isStaffRole,
} from "@/lib/permissions";
import {
  getSectionDefinition,
  sectionActionKey,
  SECTION_ACTIONS,
} from "@/lib/rbacCatalog";

// Server-side authentication for the Ad Account Request module.
//
// The caller's identity is derived from the verified Firebase ID token and
// the database user record — never from a client-supplied uid, email or role.
// All new request endpoints go through these helpers.
//
// Some legacy admin screens/pages still call APIs with a uid (x-user-id,
// callerUid in the body, or ?uid=). requireAdmin accepts that only as a
// fallback when no Authorization header is present so existing callers keep
// working during the transition. Customer-facing helpers stay token-only.

function fail(status, message, details = {}) {
  return { ok: false, status, message, ...details };
}

function authOverrides(role, storedRole) {
  return storedRole && Array.isArray(storedRole.permissions)
    ? { [role]: storedRole.permissions }
    : undefined;
}

async function authenticateUid(uid, extra = {}) {
  const user = await getUserByUid(uid);
  if (!user) {
    return fail(403, "Your account was not found.", {
      code: "AUTH_USER_NOT_FOUND",
      source: "internal",
    });
  }

  const role = user.role || "customer";
  const storedRole = await getStoredRole(role);
  return {
    ok: true,
    uid,
    user,
    role,
    overrides: authOverrides(role, storedRole),
    ...extra,
  };
}

async function readLegacyUid(request) {
  const headerUid = request.headers?.get ? request.headers.get("x-user-id") : "";
  if (headerUid && String(headerUid).trim()) return String(headerUid).trim();

  try {
    const { searchParams } = new URL(request.url);
    const queryUid = searchParams.get("callerUid") || searchParams.get("uid") || "";
    if (queryUid && queryUid.trim()) return queryUid.trim();
  } catch {
    // ignore malformed URLs
  }

  if (request?.clone) {
    try {
      const body = await request.clone().json();
      const bodyUid = body?.callerUid ?? body?.uid;
      if (typeof bodyUid === "string" && bodyUid.trim()) return bodyUid.trim();
    } catch {
      // not a JSON body (or already consumed) — no legacy uid
    }
  }
  return "";
}

export async function getAuthenticatedUser(request, options = {}) {
  const { allowLegacyUid = false, legacyUid = "" } = options || {};
  const header = request.headers?.get ? request.headers.get("authorization") : "";
  const headerText = String(header || "").trim();
  const match = /^Bearer\s+(.+)$/i.exec(headerText);

  if (!match) {
    if (allowLegacyUid) {
      const uid = String(legacyUid || "").trim() || (await readLegacyUid(request));
      if (uid) {
        const legacyAuth = await authenticateUid(uid, { legacy: true });
        if (!legacyAuth.ok) return legacyAuth;
        return legacyAuth;
      }
    }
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

  const auth = await authenticateUid(decoded.uid, { token: decoded });
  if (!auth.ok) return auth;
  return auth;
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
//
// Optional 4th argument `{ section, action }` makes the section CRUD policy
// authoritative for that call (so a role can be granted e.g. only
// `support_tickets_read` without legacy `view_tickets`). The legacy
// permission list is still required/validated for fail-closed behaviour and
// preserved in error payloads for existing clients.
export async function requireAdmin(
  request,
  permission,
  actionLabel = "perform this action",
  options = {}
) {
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

  const { section, action } = options || {};
  const useSectionPolicy = Boolean(section || action);
  if (
    useSectionPolicy &&
    (!SECTION_ACTIONS.includes(action) || !getSectionDefinition(section))
  ) {
    console.error("[apiAuth] requireAdmin called with an invalid section policy.", {
      url: request?.url,
      section,
      action,
    });
    return fail(500, "Authorization is not configured for this action. Please contact an administrator.", {
      code: "AUTH_CONFIG_ERROR",
      source: "internal",
    });
  }

  const auth = await getAuthenticatedUser(request, {
    allowLegacyUid: true,
    legacyUid: options?.legacyUid,
  });
  if (!auth.ok) return auth;
  if (!isStaffRole(auth.role)) {
    return fail(403, "Admin access required.", {
      code: "STAFF_ACCESS_REQUIRED",
      source: "internal",
      requiredPermissions,
    });
  }

  const fullAccess = auth.role === "admin" || auth.role === "director";
  let allowed;
  if (fullAccess) {
    allowed = true;
  } else if (useSectionPolicy) {
    allowed = hasSectionPermission(auth.role, section, action, auth.overrides);
  } else {
    allowed = requiredPermissions.some((candidate) =>
      hasPermission(auth.role, candidate, auth.overrides)
    );
  }

  if (!allowed) {
    return fail(403, `You do not have permission to ${actionLabel}.`, {
      code: "INTERNAL_PERMISSION_DENIED",
      source: "internal",
      requiredPermissions,
      ...(useSectionPolicy ? { section, action } : {}),
    });
  }

  return auth;
}

// Convenience wrapper for the section CRUD policy. The canonical key is
// passed as the legacy permission argument so the static fail-closed checks
// and error payloads stay consistent; the `{ section, action }` option makes
// the per-section check authoritative.
export async function requireAdminSection(request, section, action, actionLabel, extra = {}) {
  const label =
    actionLabel || `${action} ${getSectionDefinition(section)?.label || section}`;
  return requireAdmin(request, sectionActionKey(section, action), label, {
    ...extra,
    section,
    action,
  });
}
