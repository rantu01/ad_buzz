// Role/permission helpers. Static matrices below are FALLBACK defaults — the
// live source of truth is the MongoDB `roles` collection managed from
// /admin/roles (see lib/rbacCatalog.js + lib/roleModel.js).
//
// Pass DB overrides (or call setPermissionOverrides / setLevel2RouteOverrides
// once per request) to enforce permissions saved from the admin panel:
//   hasPermission(role, perm, overrides?.permissions)
//   hasSectionPermission(role, section, action, overrides?.permissions)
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
  RBAC_SECTIONS,
  SECTION_ACTIONS,
  hasPermissionInList,
  hasSectionPermissionInList,
  getEffectiveSectionActions,
} from "@/lib/rbacCatalog";

export {
  ROLES,
  ROLE_LABELS,
  STAFF_ROLES,
  PERMISSIONS,
  AD_ACCOUNT_TOPUP_PERMISSIONS,
};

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

export function isStaffRole(role) {
  return STAFF_ROLES.includes(role);
}

export function hasPermission(role, permission, overrides) {
  if (role === ROLES.ADMIN || role === ROLES.DIRECTOR) return true;
  return hasPermissionInList(permsFor(role, overrides), permission, {
    applyBaseline: isStaffRole(role),
  });
}

// Per-section CRUD check. Admin/director keep full-access bypass; legacy
// roles resolve both legacy permission aliases and the documented baseline
// sections; roles saved from the v2 editor use only their explicit actions.
export function hasSectionPermission(role, section, action, overrides) {
  if (role === ROLES.ADMIN || role === ROLES.DIRECTOR) return true;
  if (!isStaffRole(role)) return false;
  return hasSectionPermissionInList(permsFor(role, overrides), section, action, {
    applyBaseline: true,
  });
}

export function getRoleSectionActions(role, overrides) {
  if (role === ROLES.ADMIN || role === ROLES.DIRECTOR) {
    return Object.fromEntries(
      RBAC_SECTIONS.map((section) => [section.key, [...SECTION_ACTIONS]])
    );
  }
  return getEffectiveSectionActions(permsFor(role, overrides), {
    applyBaseline: isStaffRole(role),
  });
}

const ALL_ROUTE_KEYS = [
  ...new Set([
    ...RBAC_SECTIONS.flatMap((section) => section.routeKeys || []),
    "advertising",
  ]),
];

export function getAllowedRoutes(role, overrides) {
  if (role === ROLES.ADMIN || role === ROLES.DIRECTOR) {
    return [...ALL_ROUTE_KEYS];
  }
  if (!isStaffRole(role)) return [];

  const routes = [];
  const push = (key) => {
    if (key && !routes.includes(key)) routes.push(key);
  };

  for (const section of RBAC_SECTIONS) {
    // Page visibility follows the section's Read/View action, matching the
    // GET endpoint every admin page uses to load its data. Create/Update/Delete
    // independently authorize their own API actions (and UI buttons) without
    // exposing a page whose data cannot be fetched.
    if (hasSectionPermission(role, section.key, "read", overrides)) {
      for (const key of section.routeKeys || []) push(key);
    }
  }

  // Page visibility uses the same policy as the top-up API. A role does not
  // need to hold every top-up permission — any one of the permissions that
  // imply top-up capability is enough, matching both UI entry points.
  if (AD_ACCOUNT_TOPUP_PERMISSIONS.some((permission) => hasPermission(role, permission, overrides))) {
    push("ad-accounts-topup");
  }

  // The Advertising group is visible whenever any of its subpages is allowed.
  if (routes.some((key) => key.startsWith("advertising-"))) {
    push("advertising");
  }

  return routes;
}

export function canAccessRoute(role, route, overrides) {
  if (role === ROLES.ADMIN || role === ROLES.DIRECTOR) return true;
  return getAllowedRoutes(role, overrides).includes(route);
}

// Central mapping of admin panel URL prefixes → route keys used by
// getAllowedRoutes/canAccessRoute. Order matters: more specific prefixes are
// listed first so that e.g. /admin/ad-accounts-topup does not match
// /admin/ad-accounts, and /admin/help-center/categories does not match
// /admin/help-center.
export const ADMIN_ROUTE_MAP = [
  { prefix: "/admin/ad-accounts-topup", key: "ad-accounts-topup" },
  { prefix: "/admin/ad-account-requests", key: "ad-account-requests" },
  { prefix: "/admin/ad-accounts", key: "ad-accounts" },
  { prefix: "/admin/refund-verifications", key: "refund-verifications" },
  { prefix: "/admin/deposits", key: "deposits" },
  { prefix: "/admin/product-types", key: "product-types" },
  { prefix: "/admin/platforms", key: "platforms" },
  { prefix: "/admin/user-management", key: "user-management" },
  { prefix: "/admin/roles", key: "roles" },
  { prefix: "/admin/wallets", key: "wallets" },
  { prefix: "/admin/payment-methods", key: "payment-methods" },
  { prefix: "/admin/support-tickets", key: "support-tickets" },
  { prefix: "/admin/balance-logs", key: "balance-logs" },
  { prefix: "/admin/top-up-insights", key: "top-up-insights" },
  { prefix: "/admin/reports", key: "reports" },
  { prefix: "/admin/meta-api", key: "meta-api" },
  { prefix: "/admin/whatsapp", key: "whatsapp" },
  { prefix: "/admin/notices", key: "notices" },
  { prefix: "/admin/settings", key: "settings" },
  { prefix: "/admin/help-center/categories", key: "help-center-categories" },
  { prefix: "/admin/help-center/feedback", key: "help-center-feedback" },
  { prefix: "/admin/help-center", key: "help-center-articles" },
  { prefix: "/admin/chat", key: "chat" },
  { prefix: "/admin/internal-chat", key: "internal-chat" },
  { prefix: "/admin/notifications", key: "notifications" },
  { prefix: "/admin/my-account", key: "my-account" },
  { prefix: "/admin/profile", key: "profile" },
  { prefix: "/admin/advertising/overview", key: "advertising-overview" },
  { prefix: "/admin/advertising/accounts", key: "advertising-accounts" },
  { prefix: "/admin/advertising/assignments", key: "advertising-assignments" },
  { prefix: "/admin/advertising/campaigns", key: "advertising-campaigns" },
  { prefix: "/admin/advertising/performance", key: "advertising-performance" },
  { prefix: "/admin/advertising/settings", key: "advertising-settings" },
  { prefix: "/admin/advertising/integration", key: "advertising-integration" },
  { prefix: "/admin/advertising/sync-logs", key: "advertising-sync-logs" },
  { prefix: "/admin/advertising", key: "advertising" },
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

// Single entry point for page-level enforcement. Overview and mapped sections
// are evaluated through the same section policy as the API; unmapped admin
// paths remain accessible to staff. Admin/director are full-access bypass.
export function canAccessAdminPath(role, pathname, overrides) {
  const key = getAdminRouteKey(pathname);
  if (!key) return true;
  return canAccessRoute(role, key, overrides);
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
  "refund-verifications": "History",
  "ad-accounts": "Megaphone",
  "ad-accounts-topup": "ArrowUpCircle",
  "ad-account-requests": "ClipboardList",
  platforms: "Megaphone",
  "product-types": "Layers",
  "user-management": "Users",
  roles: "ShieldCheck",
  wallets: "Wallet",
  "payment-methods": "CreditCard",
  "support-tickets": "LifeBuoy",
  "balance-logs": "History",
  "top-up-insights": "TrendingUp",
  reports: "BarChart3",
  "meta-api": "RefreshCw",
  whatsapp: "MessageSquare",
  notices: "BellRing",
  settings: "Settings",
  "help-center-articles": "CircleHelp",
  "help-center-categories": "Layers",
  "help-center-feedback": "MessageSquare",
  chat: "MessageCircle",
  "internal-chat": "MessageSquare",
  notifications: "Bell",
  "my-account": "User",
  profile: "User",
  "advertising-overview": "Megaphone",
  "advertising-accounts": "Megaphone",
  "advertising-assignments": "ClipboardList",
  "advertising-campaigns": "BarChart3",
  "advertising-performance": "TrendingUp",
  "advertising-settings": "Settings",
  "advertising-integration": "RefreshCw",
  "advertising-sync-logs": "History",
};

export function getNavItemsForRole(role, overrides) {
  const routes = getAllowedRoutes(role, overrides);
  const allItems = [
    { label: "Overview", href: "/admin", key: "overview" },
    { label: "Deposit Verification", href: "/admin/deposits", key: "deposits" },
    { label: "Refund Verifications", href: "/admin/refund-verifications", key: "refund-verifications" },
    { label: "Ad Accounts", href: "/admin/ad-accounts", key: "ad-accounts" },
    { label: "Ad Accounts TopUp", href: "/admin/ad-accounts-topup", key: "ad-accounts-topup" },
    { label: "Ad Account Request", href: "/admin/ad-account-requests", key: "ad-account-requests" },
    { label: "Platforms", href: "/admin/platforms", key: "platforms" },
    { label: "Product Types", href: "/admin/product-types", key: "product-types" },
    { label: "User Management", href: "/admin/user-management", key: "user-management" },
    { label: "Wallets", href: "/admin/wallets", key: "wallets" },
    { label: "Roles & Permissions", href: "/admin/roles", key: "roles" },
    { label: "Payment Gateway", href: "/admin/payment-methods", key: "payment-methods" },
    { label: "Support Tickets", href: "/admin/support-tickets", key: "support-tickets" },
    { label: "Live Chat", href: "/admin/chat", key: "chat" },
    { label: "Internal Chat", href: "/admin/internal-chat", key: "internal-chat" },
    { label: "Portal Activity Log", href: "/admin/balance-logs", key: "balance-logs" },
    { label: "Top-Up Insights", href: "/admin/top-up-insights", key: "top-up-insights" },
    { label: "Reports", href: "/admin/reports", key: "reports" },
    { label: "Meta API", href: "/admin/meta-api", key: "meta-api" },
    { label: "WhatsApp", href: "/admin/whatsapp", key: "whatsapp" },
    { label: "Notices", href: "/admin/notices", key: "notices" },
    { label: "Help Center Articles", href: "/admin/help-center", key: "help-center-articles" },
    { label: "Help Center Categories", href: "/admin/help-center/categories", key: "help-center-categories" },
    { label: "Help Center Feedback", href: "/admin/help-center/feedback", key: "help-center-feedback" },
    { label: "Settings", href: "/admin/settings", key: "settings" },
    { label: "Advertising Overview", href: "/admin/advertising/overview", key: "advertising-overview" },
    { label: "Advertising Accounts", href: "/admin/advertising/accounts", key: "advertising-accounts" },
    { label: "Advertising Assignments", href: "/admin/advertising/assignments", key: "advertising-assignments" },
    { label: "Advertising Campaigns", href: "/admin/advertising/campaigns", key: "advertising-campaigns" },
    { label: "Advertising Performance", href: "/admin/advertising/performance", key: "advertising-performance" },
    { label: "Advertising Settings", href: "/admin/advertising/settings", key: "advertising-settings" },
    { label: "Advertising Integration", href: "/admin/advertising/integration", key: "advertising-integration" },
    { label: "Advertising Sync Logs", href: "/admin/advertising/sync-logs", key: "advertising-sync-logs" },
    { label: "Notifications", href: "/admin/notifications", key: "notifications" },
    { label: "My Account", href: "/admin/my-account", key: "my-account" },
    { label: "Profile", href: "/admin/profile", key: "profile" },
  ];

  return allItems
    .filter((item) => routes.includes(item.key))
    .map((item) => ({
      ...item,
      icon: ICONS[item.key] || "LayoutGrid",
    }));
}
