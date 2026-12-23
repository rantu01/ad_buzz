import { NextResponse } from "next/server";
import {
  getRolesWithUserStats,
  getRoleByKey,
  getStoredRole,
  createRole,
  updateRoleByKey,
  deleteRoleByKey,
} from "@/lib/roleModel";
import { getAuthenticatedUser, requireAdmin, requireAdminSection } from "@/lib/apiAuth";
import { isStaffRole, ROLES } from "@/lib/permissions";
import {
  PERMISSION_GROUPS,
  RBAC_SECTION_GROUPS,
  RBAC_SECTIONS,
  SECTION_ACTIONS,
  RBAC_SECTIONS_V2_MARKER,
  ROLE_LABELS,
  LEVEL2_ROUTE_GROUPS,
  LEVEL2_ROUTES,
  isValidPermission,
  isValidLevel2Route,
  isV2Permissions,
  normalizeRolePermissions,
  getRoleDefault,
} from "@/lib/rbacCatalog";

const KEY_RE = /^[a-z0-9_]{2,40}$/;

// Central RBAC authority. Level 2 (adsbuzz-ui-next) reads the same `roles`
// collection from the shared `ad_buzz` database, so every change saved here
// is enforced on Level 2 immediately (next session/profile refresh).

function catalogPayload() {
  return {
    permissionGroups: PERMISSION_GROUPS,
    sectionGroups: RBAC_SECTION_GROUPS,
    sections: RBAC_SECTIONS,
    actions: SECTION_ACTIONS,
    marker: RBAC_SECTIONS_V2_MARKER,
    level2RouteGroups: LEVEL2_ROUTE_GROUPS,
    level2Routes: LEVEL2_ROUTES,
  };
}

// Any staff member needs their own role's permission list to drive the admin
// UI. This scope deliberately returns only the caller's role (not every role
// or user statistic) and requires only a valid staff account.
async function getAccessPayload(request) {
  const auth = await getAuthenticatedUser(request, { allowLegacyUid: true });
  if (!auth.ok) {
    return NextResponse.json(
      { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
      { status: auth.status }
    );
  }
  if (!isStaffRole(auth.role)) {
    return NextResponse.json(
      { success: false, message: "Admin access required." },
      { status: 403 }
    );
  }

  const stored = await getStoredRole(auth.role);
  const fallback = getRoleDefault(auth.role);
  const permissions =
    stored && Array.isArray(stored.permissions)
      ? stored.permissions
      : fallback?.permissions || [];
  const level2Routes =
    stored && (Array.isArray(stored.level2Routes) || stored.level2Routes === null)
      ? stored.level2Routes
      : fallback?.level2Routes ?? null;
  const label = stored?.label || stored?.name || ROLE_LABELS[auth.role] || auth.role;
  const name = stored?.name || fallback?.name || label;

  return NextResponse.json({
    success: true,
    role: auth.role,
    roles: [
      {
        key: auth.role,
        name,
        label,
        permissions,
        level2Routes,
      },
    ],
    permissions: { [auth.role]: permissions },
    level2Routes: { [auth.role]: level2Routes },
    roleLabels: { ...ROLE_LABELS, [auth.role]: label },
  });
}

async function getOptionsPayload(request) {
  const auth = await requireAdmin(
    request,
    ["user_management_read", "roles_read"],
    "view role options"
  );
  if (!auth.ok) {
    return NextResponse.json(
      { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
      { status: auth.status }
    );
  }
  const roles = await getRolesWithUserStats();
  return NextResponse.json({
    success: true,
    roles: roles.map((role) => ({
      key: role.key,
      name: role.name,
      label: role.label,
      description: role.description || "",
      isSystem: Boolean(role.isSystem),
      userCount: role.userCount || 0,
    })),
  });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url || "http://localhost/api/admin/roles");
    const scope = searchParams.get("scope");
    if (scope === "access") return await getAccessPayload(request);
    if (scope === "options") return await getOptionsPayload(request);

    const auth = await requireAdminSection(request, "roles", "read", "view roles");
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
        { status: auth.status }
      );
    }
    const roles = await getRolesWithUserStats();
    return NextResponse.json({
      success: true,
      roles,
      catalog: catalogPayload(),
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to fetch roles." },
      { status: 500 }
    );
  }
}

function sanitisePermissions(permissions) {
  if (!Array.isArray(permissions)) return null;
  const clean = [
    ...new Set(
      permissions.filter(
        (p) => typeof p === "string" && p !== RBAC_SECTIONS_V2_MARKER && isValidPermission(p)
      )
    ),
  ];
  return clean;
}

function resolveRolePermissions(inputPermissions, previousPermissions = []) {
  if (!Array.isArray(inputPermissions)) return null;
  if (isV2Permissions(inputPermissions)) {
    return normalizeRolePermissions(inputPermissions, { previousPermissions });
  }
  return sanitisePermissions(inputPermissions);
}

function sanitiseRoutes(level2Routes) {
  if (level2Routes === null) return null;
  if (!Array.isArray(level2Routes)) return undefined;
  return [...new Set(level2Routes.filter((p) => typeof p === "string" && isValidLevel2Route(p)))];
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { callerUid, key, name, label, description, permissions, level2Routes } = body;

    const auth = await requireAdminSection(request, "roles", "create", "create roles", {
      legacyUid: callerUid,
    });
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
        { status: auth.status }
      );
    }

    const slug = String(key || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
    if (!KEY_RE.test(slug)) {
      return NextResponse.json(
        { success: false, message: "Role key must be 2-40 chars: lowercase letters, numbers, underscores." },
        { status: 400 }
      );
    }
    if (Object.values(ROLES).includes(slug)) {
      return NextResponse.json(
        { success: false, message: "That key is reserved. Pick a different role key." },
        { status: 400 }
      );
    }
    const existing = await getRoleByKey(slug);
    if (existing) {
      return NextResponse.json({ success: false, message: "A role with this key already exists." }, { status: 409 });
    }

    const cleanPerms = resolveRolePermissions(permissions, []) || [];
    const cleanRoutes = sanitiseRoutes(level2Routes);
    const isSystem = body.isSystem === true;
    const role = await createRole({
      key: slug,
      name: String(name || slug).trim(),
      label: String(label || name || slug).trim(),
      description: String(description || "").trim(),
      permissions: cleanPerms,
      level2Routes: cleanRoutes === undefined ? [] : cleanRoutes,
      isSystem,
    });
    return NextResponse.json({ success: true, message: "Role created.", role });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to create role." },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { callerUid, key, name, label, description, permissions, level2Routes } = body;

    const auth = await requireAdminSection(request, "roles", "update", "update roles", {
      legacyUid: callerUid,
    });
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
        { status: auth.status }
      );
    }
    if (!key) {
      return NextResponse.json({ success: false, message: "key is required." }, { status: 400 });
    }
    const existing = await getRoleByKey(key);
    if (!existing) {
      return NextResponse.json({ success: false, message: "Role not found." }, { status: 404 });
    }

    const updates = {};
    if (permissions !== undefined) {
      const clean = resolveRolePermissions(permissions, existing.permissions || []);
      if (clean === null) {
        return NextResponse.json({ success: false, message: "permissions must be an array." }, { status: 400 });
      }
      // Safety rail: never allow locking every admin out of role management.
      if (key === ROLES.ADMIN && !clean.includes("manage_roles")) {
        return NextResponse.json(
          { success: false, message: "The Admin role must keep the Manage Roles permission." },
          { status: 400 }
        );
      }
      updates.permissions = clean;
    }
    if (level2Routes !== undefined) {
      const clean = sanitiseRoutes(level2Routes);
      if (clean === undefined) {
        return NextResponse.json({ success: false, message: "level2Routes must be an array or null." }, { status: 400 });
      }
      updates.level2Routes = clean;
    }
    // System roles keep their canonical name/label; custom roles are renameable.
    if (!existing.isSystem) {
      if (typeof name === "string") updates.name = name.trim();
      if (typeof label === "string") updates.label = label.trim();
    }
    if (typeof description === "string") updates.description = description.trim();

    const ok = await updateRoleByKey(key, updates);
    if (!ok) {
      return NextResponse.json({ success: false, message: "Role not found." }, { status: 404 });
    }
    const role = await getRoleByKey(key);
    return NextResponse.json({ success: true, message: "Role updated. Changes apply to Level 2 immediately.", role });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to update role." },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { callerUid, key } = body;

    const auth = await requireAdminSection(request, "roles", "delete", "delete roles", {
      legacyUid: callerUid,
    });
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
        { status: auth.status }
      );
    }
    if (!key) {
      return NextResponse.json({ success: false, message: "key is required." }, { status: 400 });
    }
    const result = await deleteRoleByKey(key);
    if (!result.ok && result.reason === "system") {
      return NextResponse.json({ success: false, message: "System roles cannot be deleted." }, { status: 400 });
    }
    if (!result.ok && result.reason === "assigned") {
      return NextResponse.json(
        { success: false, message: `Cannot delete: ${result.count} user(s) still have this role. Reassign them first.` },
        { status: 400 }
      );
    }
    if (!result.ok) {
      return NextResponse.json({ success: false, message: "Role not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: "Role deleted." });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to delete role." },
      { status: 500 }
    );
  }
}
