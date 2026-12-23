// Role/permission helpers. Static matrices below are FALLBACK defaults — the
// live source of truth is the MongoDB `roles` collection managed from
// /admin/roles (see lib/rbacCatalog.js + lib/roleModel.js).
//
// Pass DB overrides (or call setPermissionOverrides / setLevel2RouteOverrides
// once per request) to enforce permissions saved from the admin panel:
//   hasPermission(role, perm, overrides?.permissions)
//   canAccessRoute(role, route, overrides?.permissions)
//   canAccessLevel2Route(pathname, role, overrides?.routes)

import {
  ROLES,
  ROLE_LABELS,
  STAFF_ROLES,
  PERMISSIONS,
  AD_ACCOUNT_TOPUP_PERMISSIONS,
  SYSTEM_ROLE_DEFAULTS,
  LEVEL2_ROUTES,
} from "@/lib/rbacCatalog";

export { ROLES, ROLE_LABELS, STAFF_ROLES, PERMISSIONS, AD_ACCOUNT_TOPUP_PERMISSIONS };

const MANAGED_L2_PATHS = new Set(LEVEL2_ROUTES.map((r) => r.path));

const ROLE_PERMISSIONS = Object.fromEntries(
  SYSTEM_ROLE_DEFAULTS.map((r) => [r.key, r.permissions])
);

const ROLE_LEVEL2_ROUTES = Object.fromEntries(
  SYSTEM_ROLE_DEFAULTS.map((r) => [r.key, r.level2Routes])
);

// Optional in-memory overrides, keyed by role key:
//   { permissions: { admin: [...] }, routes: { admin: [...] } }
let permissionOverrides = null;
let level2RouteOverrides = null;

export function setPermissionOverrides(map) {
  permissionOverrides = map || null;
}

export function setLevel2RouteOverrides(map) {
  level2RouteOverrides = map || null;
}

function permsFor(role, overrides) {
  const map = overrides || permissionOverrides;
  if (map && Array.isArray(map[role])) return map[role];
  return ROLE_PERMISSIONS[role] || [];
}

function routesFor(role, overrides) {
  const map = overrides || level2RouteOverrides;
  if (map && (Array.isArray(map[role]) || map[role] === null)) return map[role];
  if (!(role in ROLE_LEVEL2_ROUTES)) return null; // unknown role → unrestricted (legacy)
  return ROLE_LEVEL2_ROUTES[role];
}

export function hasPermission(role, permission, overrides) {
  return permsFor(role, overrides).includes(permission);
}

export function getAllowedRoutes(role, overrides) {
  const routes = [];

  if (hasPermission(role, PERMISSIONS.VIEW_DEPOSITS, overrides) || hasPermission(role, PERMISSIONS.APPROVE_DEPOSITS, overrides)) {
    routes.push("deposits");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_AD_ACCOUNTS, overrides)) {
    routes.push("ad-accounts");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_USERS, overrides) || hasPermission(role, PERMISSIONS.CREATE_USERS, overrides)) {
    routes.push("user-management");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_ROLES, overrides) || hasPermission(role, PERMISSIONS.MANAGE_ROLES, overrides)) {
    routes.push("roles");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_TICKETS, overrides) || hasPermission(role, PERMISSIONS.MANAGE_TICKETS, overrides)) {
    routes.push("support-tickets");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_PAYMENT_METHODS, overrides) || hasPermission(role, PERMISSIONS.MANAGE_PAYMENT_METHODS, overrides)) {
    routes.push("payment-methods");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_BALANCE_LOGS, overrides)) {
    routes.push("balance-logs");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_REPORTS, overrides)) {
    routes.push("reports");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_META_API, overrides) || hasPermission(role, PERMISSIONS.MANAGE_META_API, overrides)) {
    routes.push("meta-api");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_WHATSAPP, overrides) || hasPermission(role, PERMISSIONS.MANAGE_WHATSAPP, overrides)) {
    routes.push("whatsapp");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_SETTINGS, overrides) || hasPermission(role, PERMISSIONS.MANAGE_SETTINGS, overrides)) {
    routes.push("settings");
  }
  if (hasPermission(role, PERMISSIONS.VIEW_TOPUP_INSIGHTS, overrides)) {
    routes.push("top-up-insights");
  }
  // Page visibility uses the same policy as the top-up API. A role does not
  // need to hold every top-up permission — any one of the permissions that
  // imply top-up capability is enough, matching both UI entry points.
  if (
    role === ROLES.ADMIN ||
    role === ROLES.DIRECTOR ||
    AD_ACCOUNT_TOPUP_PERMISSIONS.some((permission) => hasPermission(role, permission, overrides))
  ) {
    routes.push("ad-accounts-topup");
  }
  // Admin/director are full-access roles by design. Their saved role document
  // may predate this module, so grant the new route explicitly to keep the
  // sidebar, page guard and API authorization in agreement.
  if (
    role === ROLES.ADMIN ||
    role === ROLES.DIRECTOR ||
    hasPermission(role, PERMISSIONS.VIEW_AD_ACCOUNT_REQUESTS, overrides) ||
    hasPermission(role, PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS, overrides)
  ) {
    routes.push("ad-account-requests");
  }
  if (
    role === ROLES.ADMIN ||
    role === ROLES.DIRECTOR ||
    hasPermission(role, PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS, overrides)
  ) {
    routes.push("platforms", "product-types");
  }
  // Admin/director keep full access even when their saved role document
  // predates the notice module (roles are seeded with $setOnInsert only).
  if (
    role === ROLES.ADMIN ||
    role === ROLES.DIRECTOR ||
    hasPermission(role, PERMISSIONS.VIEW_NOTICES, overrides) ||
    hasPermission(role, PERMISSIONS.MANAGE_NOTICES, overrides)
  ) {
    routes.push("notices");
  }
  // Wallets. Admin/director always get access; others need explicit perms.
  if (
    role === ROLES.ADMIN ||
    role === ROLES.DIRECTOR ||
    hasPermission(role, PERMISSIONS.VIEW_WALLETS, overrides) ||
    hasPermission(role, PERMISSIONS.MANAGE_WALLETS, overrides)
  ) {
    routes.push("wallets");
  }
  // Advertising Management System. Uses existing permissions so no existing
  // role document needs to be modified (roles are seeded with $setOnInsert).
  if (
    role === ROLES.ADMIN ||
    role === ROLES.DIRECTOR ||
    hasPermission(role, PERMISSIONS.VIEW_AD_INSIGHTS, overrides) ||
    hasPermission(role, PERMISSIONS.VIEW_AD_ACCOUNTS, overrides) ||
    hasPermission(role, PERMISSIONS.VIEW_META_API, overrides) ||
    hasPermission(role, PERMISSIONS.ASSIGN_AD_ACCOUNTS, overrides)
  ) {
    routes.push("advertising");
  }

  return routes;
}

export function canAccessRoute(role, route, overrides) {
  if (role === ROLES.ADMIN) return true;
  return getAllowedRoutes(role, overrides).includes(route);
}

// Central mapping of admin panel URL prefixes → route keys used by
// getAllowedRoutes/canAccessRoute. Longest prefix wins so that e.g.
// /admin/ad-accounts-topup does not match /admin/ad-accounts.
export const ADMIN_ROUTE_MAP = [
  { prefix: "/admin/ad-accounts-topup", key: "ad-accounts-topup" },
  { prefix: "/admin/product-types", key: "product-types" },
  { prefix: "/admin/platforms", key: "platforms" },
  { prefix: "/admin/ad-account-requests", key: "ad-account-requests" },
  { prefix: "/admin/ad-accounts", key: "ad-accounts" },
  { prefix: "/admin/user-management", key: "user-management" },
  { prefix: "/admin/roles", key: "roles" },
  { prefix: "/admin/support-tickets", key: "support-tickets" },
  { prefix: "/admin/payment-methods", key: "payment-methods" },
  { prefix: "/admin/balance-logs", key: "balance-logs" },
  { prefix: "/admin/top-up-insights", key: "top-up-insights" },
  { prefix: "/admin/reports", key: "reports" },
  { prefix: "/admin/meta-api", key: "meta-api" },
  { prefix: "/admin/whatsapp", key: "whatsapp" },
  { prefix: "/admin/settings", key: "settings" },
  { prefix: "/admin/deposits", key: "deposits" },
  { prefix: "/admin/refund-verifications", key: "deposits" },
  { prefix: "/admin/help-center", key: "help-center" },
  { prefix: "/admin/notices", key: "notices" },
  { prefix: "/admin/advertising", key: "advertising" },
  { prefix: "/admin/wallets", key: "wallets" },
];

// Returns the route key for an admin pathname, "overview" for /admin itself,
// or null when the path has no permission mapping (always allowed for staff).
export function getAdminRouteKey(pathname) {
  if (!pathname || !pathname.startsWith("/admin")) return null;
  if (pathname === "/admin" || pathname === "/admin/") return "overview";
  const match = ADMIN_ROUTE_MAP.find(
    (entry) => pathname === entry.prefix || pathname.startsWith(entry.prefix + "/")
  );
  return match ? match.key : null;
}

// Single entry point for page-level enforcement. Overview and unmapped
// admin paths are accessible to every staff role; everything else must pass
// canAccessRoute (admin role always passes).
export function canAccessAdminPath(role, pathname, overrides) {
  const key = getAdminRouteKey(pathname);
  if (!key || key === "overview") return true;
  return canAccessRoute(role, key, overrides);
}

export function isStaffRole(role) {
  return STAFF_ROLES.includes(role);
}

// Level 2 (adsbuzz-ui-next) page access. `allowed` is the role's level2Routes:
// null/undefined → unrestricted (legacy behaviour, never blocks existing users).
// Managed pages require an EXACT match; unmanaged sub-paths inherit the parent.
export function canAccessLevel2Route(pathname, role, overrides) {
  if (role === ROLES.ADMIN) return true;
  const allowed = routesFor(role, overrides);
  if (allowed === null || allowed === undefined) return true;
  if (pathname === "/") return allowed.includes("/");
  if (MANAGED_L2_PATHS.has(pathname)) return allowed.includes(pathname);
  return allowed.some((p) => p !== "/" && (pathname === p || pathname.startsWith(p + "/")));
}

export function getLevel2RoutesForRole(role, overrides) {
  const allowed = routesFor(role, overrides);
  if (allowed === null || allowed === undefined) return null;
  return allowed;
}

const ICONS = {
  overview: "LayoutGrid",
  deposits: "DollarSign",
  "ad-accounts": "Megaphone",
  "user-management": "Users",
  roles: "ShieldCheck",
  "support-tickets": "LifeBuoy",
  "balance-logs": "History",
  reports: "BarChart3",
  "meta-api": "RefreshCw",
  whatsapp: "MessageSquare",
  settings: "Settings",
  "top-up-insights": "TrendingUp",
  "ad-accounts-topup": "ArrowUpCircle",
  "ad-account-requests": "ClipboardList",
  platforms: "Megaphone",
  "product-types": "Layers",
  notices: "Megaphone",
  wallets: "Wallet",
};

export function getNavItemsForRole(role, overrides) {
  const routes = getAllowedRoutes(role, overrides);
  const allItems = [
    { label: "Overview", href: "/admin", key: "overview" },
    { label: "Deposit Verification", href: "/admin/deposits", key: "deposits" },
    { label: "Ad Accounts", href: "/admin/ad-accounts", key: "ad-accounts" },
    { label: "Ad Accounts TopUp", href: "/admin/ad-accounts-topup", key: "ad-accounts-topup" },
    { label: "Ad Account Request", href: "/admin/ad-account-requests", key: "ad-account-requests" },
    { label: "Platforms", href: "/admin/platforms", key: "platforms" },
    { label: "Product Types", href: "/admin/product-types", key: "product-types" },
    { label: "User Management", href: "/admin/user-management", key: "user-management" },
    { label: "Wallets", href: "/admin/wallets", key: "wallets" },
    { label: "Roles & Permissions", href: "/admin/roles", key: "roles" },
    { label: "Support Tickets", href: "/admin/support-tickets", key: "support-tickets" },
    { label: "Portal Activity Log", href: "/admin/balance-logs", key: "balance-logs" },
    { label: "Top-Up Insights", href: "/admin/top-up-insights", key: "top-up-insights" },
    { label: "Reports", href: "/admin/reports", key: "reports" },
    { label: "Meta API", href: "/admin/meta-api", key: "meta-api" },
    { label: "WhatsApp", href: "/admin/whatsapp", key: "whatsapp" },
    { label: "Notices", href: "/admin/notices", key: "notices" },
    { label: "Settings", href: "/admin/settings", key: "settings" },
  ];

  return allItems
    .filter((item) => (item.key === "overview" ? true : routes.includes(item.key)))
    .map((item) => ({
      ...item,
      icon: ICONS[item.key] || "LayoutGrid",
    }));
}
