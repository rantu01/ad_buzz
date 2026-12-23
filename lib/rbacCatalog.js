// Central RBAC catalog — shared source of truth for Level 1 (ad-buzz) and
// Level 2 (adsbuzz-ui-next). Both projects read role documents from the SAME
// MongoDB `roles` collection (shared `ad_buzz` database), so any change saved
// from the Level 1 admin panel is enforced on Level 2 automatically.
//
// Role document shape in MongoDB:
// {
//   key: "admin",               // unique slug, e.g. "key_manager"
//   name: "Admin",              // display name
//   label: "Admin",             // short label shown in tables/pills
//   description: "...",
//   permissions: ["view_users", ...],  // Level 1 granular permissions
//   level2Routes: ["/", "/customers", ...], // Level 2 page access (null = unrestricted legacy)
//   isSystem: true,             // system roles cannot be deleted, only edited
//   createdAt, updatedAt
// }
//
// Level 1 permissions support two generations of keys:
//   1. Legacy granular keys (`view_ad_accounts`, `manage_tickets`, ...).
//   2. Per-section CRUD keys (`ad_accounts_read`, `ad_accounts_create`,
//      `ad_accounts_update`, `ad_accounts_delete`) plus the internal
//      `__rbac_sections_v2__` marker written when a role is saved from the
//      section permission editor.
//
// Stored legacy keys are treated as aliases for their mapped section actions
// so existing role documents keep working without any migration.

export const ROLES = {
  ADMIN: "admin",
  DIRECTOR: "director",
  HR: "hr",
  KEY_MANAGER: "key_manager",
  ACCOUNTS_MANAGER: "accounts_manager",
  APPROVAL_MANAGER: "approval_manager",
  SUPPORT_EXECUTIVE: "support_executive",
  TECHNICAL_MANAGER: "technical_manager", // legacy — kept for backward compatibility
  CUSTOMER: "customer",
};

export const ROLE_LABELS = {
  admin: "Admin",
  director: "Director",
  hr: "HR",
  key_manager: "Key Manager",
  accounts_manager: "Accounts Manager",
  approval_manager: "Approval Manager",
  support_executive: "Support Executive",
  technical_manager: "Technical Manager",
  customer: "Customer",
};

export const STAFF_ROLES = [
  ROLES.ADMIN,
  ROLES.DIRECTOR,
  ROLES.HR,
  ROLES.KEY_MANAGER,
  ROLES.ACCOUNTS_MANAGER,
  ROLES.APPROVAL_MANAGER,
  ROLES.SUPPORT_EXECUTIVE,
  ROLES.TECHNICAL_MANAGER,
];

// The 7 required system roles for the Role Management dashboard.
export const SYSTEM_ROLE_KEYS = [
  ROLES.ADMIN,
  ROLES.DIRECTOR,
  ROLES.HR,
  ROLES.KEY_MANAGER,
  ROLES.ACCOUNTS_MANAGER,
  ROLES.APPROVAL_MANAGER,
  ROLES.SUPPORT_EXECUTIVE,
];

export const PERMISSIONS = {
  // ---------- Ad Accounts ----------
  VIEW_AD_ACCOUNTS: "view_ad_accounts",
  MANAGE_AD_ACCOUNTS: "manage_ad_accounts",
  ASSIGN_AD_ACCOUNTS: "assign_ad_accounts",
  VIEW_AD_INSIGHTS: "view_ad_insights",
  VIEW_TOPUP_INSIGHTS: "view_topup_insights",
  VIEW_TOPUP_RECORDS: "view_topup_records",

  // ---------- Users ----------
  VIEW_USERS: "view_users",
  CREATE_USERS: "create_users",
  MANAGE_USER_ROLES: "manage_user_roles",
  MANAGE_USER_BALANCE: "manage_user_balance",

  // ---------- Roles ----------
  VIEW_ROLES: "view_roles",
  MANAGE_ROLES: "manage_roles",

  // ---------- Deposits / Withdrawals ----------
  VIEW_DEPOSITS: "view_deposits",
  APPROVE_DEPOSITS: "approve_deposits",
  REJECT_DEPOSITS: "reject_deposits",
  VIEW_WITHDRAWALS: "view_withdrawals",
  APPROVE_WITHDRAWALS: "approve_withdrawals",
  REJECT_WITHDRAWALS: "reject_withdrawals",

  // ---------- Support Tickets ----------
  VIEW_TICKETS: "view_tickets",
  MANAGE_TICKETS: "manage_tickets",

  // ---------- Portal Activity Log ----------
  VIEW_BALANCE_LOGS: "view_balance_logs",

  // ---------- Reports ----------
  VIEW_REPORTS: "view_reports",

  // ---------- Payment Methods ----------
  VIEW_PAYMENT_METHODS: "view_payment_methods",
  MANAGE_PAYMENT_METHODS: "manage_payment_methods",

  // ---------- Settings ----------
  VIEW_SETTINGS: "view_settings",
  MANAGE_SETTINGS: "manage_settings",

  // ---------- Meta API ----------
  VIEW_META_API: "view_meta_api",
  MANAGE_META_API: "manage_meta_api",

  // ---------- WhatsApp ----------
  VIEW_WHATSAPP: "view_whatsapp",
  MANAGE_WHATSAPP: "manage_whatsapp",

  // ---------- Unlimited Balance ----------
  UNLIMITED_BALANCE: "unlimited_balance",

  // ---------- Ad Accounts TopUp ----------
  VIEW_AD_ACCOUNTS_TOPUP: "view_ad_accounts_topup",

  // ---------- Ad Account Requests ----------
  VIEW_AD_ACCOUNT_REQUESTS: "view_ad_account_requests",
  MANAGE_AD_ACCOUNT_REQUESTS: "manage_ad_account_requests",

  // ---------- Notices & Announcements ----------
  VIEW_NOTICES: "view_notices",
  MANAGE_NOTICES: "manage_notices",

  // ---------- Wallets ----------
  VIEW_WALLETS: "view_wallets",
  MANAGE_WALLETS: "manage_wallets",
};

// Permissions that authorize the ad-account top-up action. There are two UI
// entry points for this action (`/admin/ad-accounts-topup` and the Top-Up
// button on `/admin/ad-accounts`), so any of these existing permissions is
// sufficient. This constant is shared by the route/API authorization and the
// page/sidebar route guard so they cannot drift apart.
export const AD_ACCOUNT_TOPUP_PERMISSIONS = [
  PERMISSIONS.VIEW_AD_ACCOUNTS_TOPUP,
  PERMISSIONS.MANAGE_AD_ACCOUNTS,
  PERMISSIONS.UNLIMITED_BALANCE,
];

// Horizontal module/add-on tabs shown on the legacy Edit Role screen. Kept
// for backwards compatibility with API consumers; the section editor uses
// RBAC_SECTION_GROUPS below.
export const PERMISSION_GROUPS = [
  {
    key: "dashboard",
    label: "Dashboard",
    permissions: [
      { key: "view_ad_insights", label: "View Ad Insights" },
      { key: "view_topup_insights", label: "View Top-Up Insights" },
      { key: "view_topup_records", label: "View Top-Up Records" },
      { key: "view_reports", label: "View Reports" },
    ],
  },
  {
    key: "users",
    label: "Users",
    permissions: [
      { key: "view_users", label: "View Users" },
      { key: "create_users", label: "Create Users" },
      { key: "manage_user_roles", label: "Manage User Roles" },
      { key: "manage_user_balance", label: "Manage User Balance" },
    ],
  },
  {
    key: "roles",
    label: "Roles",
    permissions: [
      { key: "view_roles", label: "View Roles" },
      { key: "manage_roles", label: "Manage Roles & Permissions" },
    ],
  },
  {
    key: "ad_accounts",
    label: "Ad Accounts",
    permissions: [
      { key: "view_ad_accounts", label: "View Ad Accounts" },
      { key: "manage_ad_accounts", label: "Manage Ad Accounts" },
      { key: "assign_ad_accounts", label: "Assign Ad Accounts" },
      { key: "view_ad_accounts_topup", label: "View Ad Accounts Top-Up" },
      { key: "unlimited_balance", label: "Unlimited Balance Top-Up" },
    ],
  },
  {
    key: "deposits",
    label: "Deposits & Wallet",
    permissions: [
      { key: "view_deposits", label: "View Deposits" },
      { key: "approve_deposits", label: "Approve Deposits" },
      { key: "reject_deposits", label: "Reject Deposits" },
      { key: "view_withdrawals", label: "View Withdrawals" },
      { key: "approve_withdrawals", label: "Approve Withdrawals" },
      { key: "reject_withdrawals", label: "Reject Withdrawals" },
    ],
  },
  {
    key: "tickets",
    label: "Support Tickets",
    permissions: [
      { key: "view_tickets", label: "View Tickets" },
      { key: "manage_tickets", label: "Manage Tickets" },
    ],
  },
  {
    key: "ad_account_requests",
    label: "Ad Account Requests",
    permissions: [
      { key: "view_ad_account_requests", label: "View Ad Account Requests" },
      { key: "manage_ad_account_requests", label: "Manage Ad Account Requests" },
    ],
  },
  {
    key: "finance",
    label: "Finance & Reports",
    permissions: [
      { key: "view_balance_logs", label: "View Portal Activity Log" },
      { key: "view_payment_methods", label: "View Payment Methods" },
      { key: "manage_payment_methods", label: "Manage Payment Methods" },
    ],
  },
  {
    key: "integrations",
    label: "Integrations",
    permissions: [
      { key: "view_meta_api", label: "View Meta API" },
      { key: "manage_meta_api", label: "Manage Meta API" },
      { key: "view_whatsapp", label: "View WhatsApp" },
      { key: "manage_whatsapp", label: "Manage WhatsApp" },
    ],
  },
  {
    key: "notices",
    label: "Notices",
    permissions: [
      { key: "view_notices", label: "View Notices" },
      { key: "manage_notices", label: "Create, Publish & Manage Notices" },
    ],
  },
  {
    key: "wallets",
    label: "Wallets",
    permissions: [
      { key: "view_wallets", label: "View Wallets" },
      { key: "manage_wallets", label: "Manage Wallets" },
    ],
  },
  {
    key: "settings",
    label: "Settings",
    permissions: [
      { key: "view_settings", label: "View Settings" },
      { key: "manage_settings", label: "Manage Settings" },
    ],
  },
];

// Every routable page of Level 2 (adsbuzz-ui-next), grouped for the
// "Level 2 Page Access" section of the Edit Role screen.
export const LEVEL2_ROUTE_GROUPS = [
  {
    key: "core",
    label: "Core",
    routes: [
      { path: "/", label: "Dashboard" },
      { path: "/customers", label: "Customers (CRM Hub)" },
      { path: "/invoices", label: "Invoices" },
    ],
  },
  {
    key: "sales",
    label: "Sales (POS)",
    routes: [
      { path: "/sales", label: "Sales Entry" },
      { path: "/sale-setup", label: "Sale Setup" },
      { path: "/topups", label: "Topups Audit" },
      { path: "/refund", label: "Refund" },
    ],
  },
  {
    key: "inventory",
    label: "Accounts & Inventory",
    routes: [
      { path: "/ad-accounts", label: "Ad Accounts" },
      { path: "/series", label: "Series" },
      { path: "/cards", label: "Cards" },
      { path: "/platforms", label: "Platform" },
      { path: "/wallets", label: "Wallets" },
      { path: "/vendors", label: "Vendors" },
    ],
  },
  {
    key: "analytics",
    label: "Analytics",
    routes: [
      { path: "/reports", label: "Reports" },
      { path: "/insights", label: "Insights" },
    ],
  },
  {
    key: "office",
    label: "Office Expense (LMS add-on)",
    routes: [
      { path: "/office-expense", label: "Office Expense Dashboard" },
      { path: "/office-expense/entry", label: "Monthly Data Entry" },
      { path: "/office-expense/wallet", label: "Office Wallet" },
      { path: "/office-expense/settings", label: "Office Expense Settings" },
    ],
  },
  {
    key: "system",
    label: "System",
    routes: [{ path: "/settings", label: "Settings" }],
  },
];

export const LEVEL2_ROUTES = LEVEL2_ROUTE_GROUPS.flatMap((g) =>
  g.routes.map((r) => ({ ...r, group: g.label }))
);

// ---------------------------------------------------------------------------
// Section CRUD permissions
// ---------------------------------------------------------------------------

export const SECTION_ACTIONS = ["read", "create", "update", "delete"];

// For dashboard sub-sections, only "view" (read) action is applicable
export const DASHBOARD_SECTION_ACTIONS = ["view"];

export const SECTION_ACTION_LABELS = {
  read: "Read / View",
  create: "Write / Create",
  update: "Update / Edit",
  delete: "Delete",
  view: "View",
};

// Internal marker written whenever a role is saved from the section CRUD
// editor. It enables strict per-section (no legacy baseline) evaluation and
// must never be exposed as a selectable checkbox.
export const RBAC_SECTIONS_V2_MARKER = "__rbac_sections_v2__";

export function sectionActionKey(section, action) {
  return `${section}_${action}`;
}

// Section inventory. `legacy` lists legacy permission keys that imply each
// section action. `baseline` lists actions available to legacy (pre-v2) staff
// roles without an explicit permission stored. `routeKeys` are the route keys
// used by getAllowedRoutes / ADMIN_ROUTE_MAP.
export const RBAC_SECTIONS = [
  {
    key: "overview",
    label: "Overview / Dashboard",
    group: "overview",
    description: "Admin landing page (/admin) and dashboard widgets.",
    routeKeys: ["overview"],
    baseline: ["read"],
    legacy: {},
  },
  // Dashboard sub-sections (view-only, no CRUD)
  {
    key: "dashboard_today_sell_insights",
    label: "Today Sell Insights",
    group: "overview",
    description: "Real-time top-up performance for today by role (7 metrics).",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "dashboard_platform_operations",
    label: "Platform & Operations",
    group: "overview",
    description: "Live snapshot of customers, Meta ad accounts, deposits, and support queue.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "dashboard_topup_performance",
    label: "Top-Up Performance",
    group: "overview",
    description: "Lifetime volume, monthly velocity, and attribution across staff and client roles.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "dashboard_topup_graph",
    label: "Top-Up Graph",
    group: "overview",
    description: "Top-up volume (USD) per month chart with 12-month trend.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "dashboard_top_ad_accounts",
    label: "Top Ad Accounts",
    group: "overview",
    description: "Highest-volume accounts ranked by top-up amount (Lifetime & Last Month).",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "deposits",
    label: "Deposit Verification",
    group: "finance",
    description: "Customer deposit requests awaiting verification.",
    routeKeys: ["deposits"],
    legacy: {
      read: [PERMISSIONS.VIEW_DEPOSITS, PERMISSIONS.APPROVE_DEPOSITS],
      update: [PERMISSIONS.APPROVE_DEPOSITS, PERMISSIONS.REJECT_DEPOSITS],
    },
  },
  {
    key: "refund_verifications",
    label: "Refund Verifications",
    group: "finance",
    description: "Customer refund claims, approvals and rejections.",
    routeKeys: ["refund-verifications"],
    legacy: {
      read: [PERMISSIONS.VIEW_DEPOSITS, PERMISSIONS.APPROVE_DEPOSITS],
      update: [PERMISSIONS.APPROVE_DEPOSITS, PERMISSIONS.REJECT_DEPOSITS],
    },
  },
  {
    key: "payment_methods",
    label: "Payment Gateway / Methods",
    group: "finance",
    description: "Deposit payment methods and customer assignment.",
    routeKeys: ["payment-methods"],
    legacy: {
      read: [PERMISSIONS.VIEW_PAYMENT_METHODS, PERMISSIONS.MANAGE_PAYMENT_METHODS],
      create: [PERMISSIONS.MANAGE_PAYMENT_METHODS],
      update: [PERMISSIONS.MANAGE_PAYMENT_METHODS],
      delete: [PERMISSIONS.MANAGE_PAYMENT_METHODS],
    },
  },
  {
    key: "balance_logs",
    label: "Portal Activity Log",
    group: "finance",
    description: "Balance log / portal activity history.",
    routeKeys: ["balance-logs"],
    legacy: {
      read: [PERMISSIONS.VIEW_BALANCE_LOGS],
    },
  },
  {
    key: "top_up_insights",
    label: "Top-Up Insights",
    group: "finance",
    description: "Top-up analytics and summaries.",
    routeKeys: ["top-up-insights"],
    legacy: {
      read: [PERMISSIONS.VIEW_TOPUP_INSIGHTS],
    },
  },
  {
    key: "reports",
    label: "Reports",
    group: "finance",
    description: "Admin report generation and exports.",
    routeKeys: ["reports"],
    legacy: {
      read: [PERMISSIONS.VIEW_REPORTS],
    },
  },
  // Finance sub-sections (detailed breakdown)
  {
    key: "finance_deposits_list",
    label: "Deposit Verification — List",
    group: "finance",
    description: "View and filter deposit requests list.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "finance_deposits_approve",
    label: "Deposit Verification — Approve/Reject",
    group: "finance",
    description: "Approve or reject individual deposit requests.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "finance_deposits_stats",
    label: "Deposit Verification — Stats",
    group: "finance",
    description: "Deposit statistics and summary cards.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "finance_refunds_list",
    label: "Refund Verifications — List",
    group: "finance",
    description: "View and filter refund requests list.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "finance_refunds_approve",
    label: "Refund Verifications — Approve/Reject",
    group: "finance",
    description: "Approve or reject individual refund requests with proof review.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "finance_payment_methods_list",
    label: "Payment Methods — List",
    group: "finance",
    description: "View configured payment methods.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "finance_payment_methods_manage",
    label: "Payment Methods — Create/Edit/Delete",
    group: "finance",
    description: "Create, update, delete payment methods and assign to users.",
    routeKeys: [],
    actions: ["view", "create", "update", "delete"],
    legacy: {},
  },
  {
    key: "finance_balance_logs",
    label: "Portal Activity Log",
    group: "finance",
    description: "Balance log / portal activity history with filters.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "finance_topup_insights",
    label: "Top-Up Insights",
    group: "finance",
    description: "Top-up analytics, summaries, and charts.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "finance_reports_generate",
    label: "Reports — Generate & Export",
    group: "finance",
    description: "Generate and export admin reports (CSV, PDF).",
    routeKeys: [],
    actions: ["view", "create"],
    legacy: {},
  },
  {
    key: "ad_accounts",
    label: "Ad Accounts",
    group: "advertising",
    description: "Managed Meta ad accounts, summaries and assignments.",
    routeKeys: ["ad-accounts"],
    legacy: {
      read: [
        PERMISSIONS.VIEW_AD_ACCOUNTS,
        PERMISSIONS.MANAGE_AD_ACCOUNTS,
        PERMISSIONS.ASSIGN_AD_ACCOUNTS,
        PERMISSIONS.VIEW_AD_INSIGHTS,
        PERMISSIONS.VIEW_REPORTS,
        PERMISSIONS.VIEW_TOPUP_INSIGHTS,
        PERMISSIONS.VIEW_TOPUP_RECORDS,
        PERMISSIONS.VIEW_AD_ACCOUNTS_TOPUP,
        PERMISSIONS.UNLIMITED_BALANCE,
      ],
      create: [PERMISSIONS.MANAGE_AD_ACCOUNTS],
      update: [PERMISSIONS.MANAGE_AD_ACCOUNTS],
      delete: [PERMISSIONS.MANAGE_AD_ACCOUNTS],
    },
  },
  {
    key: "ad_account_topup",
    label: "Ad Account Top-Up",
    group: "advertising",
    description: "Top-up ad account balances / spend caps.",
    routeKeys: ["ad-accounts-topup"],
    legacy: {
      read: [...AD_ACCOUNT_TOPUP_PERMISSIONS],
      create: [...AD_ACCOUNT_TOPUP_PERMISSIONS],
    },
  },
  {
    key: "ad_account_requests",
    label: "Ad Account Requests",
    group: "advertising",
    description: "Customer ad account requests and review workflow.",
    routeKeys: ["ad-account-requests"],
    legacy: {
      read: [PERMISSIONS.VIEW_AD_ACCOUNT_REQUESTS, PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS],
      update: [PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS],
    },
  },
  {
    key: "platforms",
    label: "Platforms",
    group: "advertising",
    description: "Ad platform catalog.",
    routeKeys: ["platforms"],
    legacy: {
      read: [PERMISSIONS.VIEW_AD_ACCOUNT_REQUESTS, PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS],
      create: [PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS],
      update: [PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS],
      delete: [PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS],
    },
  },
  {
    key: "product_types",
    label: "Product Types",
    group: "advertising",
    description: "Ad product type catalog.",
    routeKeys: ["product-types"],
    legacy: {
      read: [PERMISSIONS.VIEW_AD_ACCOUNT_REQUESTS, PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS],
      create: [PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS],
      update: [PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS],
      delete: [PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS],
    },
  },
  {
    key: "advertising_overview",
    label: "Advertising — Overview",
    group: "advertising",
    description: "Advertising management overview dashboard.",
    routeKeys: ["advertising-overview"],
    legacy: {
      read: [PERMISSIONS.VIEW_AD_INSIGHTS],
    },
  },
  {
    key: "advertising_accounts",
    label: "Advertising — Accounts",
    group: "advertising",
    description: "Advertising ad account selection and status view.",
    routeKeys: ["advertising-accounts"],
    legacy: {
      read: [PERMISSIONS.VIEW_AD_ACCOUNTS],
    },
  },
  {
    key: "advertising_assignments",
    label: "Advertising — Assignments",
    group: "advertising",
    description: "Advertising staff/customer account assignments.",
    routeKeys: ["advertising-assignments"],
    legacy: {
      read: [PERMISSIONS.ASSIGN_AD_ACCOUNTS],
      create: [PERMISSIONS.ASSIGN_AD_ACCOUNTS],
      update: [PERMISSIONS.ASSIGN_AD_ACCOUNTS],
      delete: [PERMISSIONS.ASSIGN_AD_ACCOUNTS],
    },
  },
  {
    key: "advertising_campaigns",
    label: "Advertising — Campaigns",
    group: "advertising",
    description: "Meta campaign insights and status actions.",
    routeKeys: ["advertising-campaigns"],
    legacy: {
      read: [PERMISSIONS.VIEW_AD_INSIGHTS],
      update: [PERMISSIONS.MANAGE_AD_ACCOUNTS],
    },
  },
  {
    key: "advertising_performance",
    label: "Advertising — Performance",
    group: "advertising",
    description: "Advertising performance and breakdown reports.",
    routeKeys: ["advertising-performance"],
    legacy: {
      read: [PERMISSIONS.VIEW_AD_INSIGHTS],
    },
  },
  {
    key: "advertising_settings",
    label: "Advertising — Settings",
    group: "advertising",
    description: "Advertising configuration settings.",
    routeKeys: ["advertising-settings"],
    legacy: {
      read: [PERMISSIONS.VIEW_META_API],
      update: [PERMISSIONS.MANAGE_SETTINGS],
    },
  },
  {
    key: "advertising_integration",
    label: "Advertising — Integration",
    group: "advertising",
    description: "Meta integration status and connection test.",
    routeKeys: ["advertising-integration"],
    legacy: {
      read: [PERMISSIONS.VIEW_META_API],
      update: [PERMISSIONS.MANAGE_META_API],
    },
  },
  {
    key: "advertising_sync_logs",
    label: "Advertising — Sync Logs",
    group: "advertising",
    description: "Advertising sync activity logs.",
    routeKeys: ["advertising-sync-logs"],
    legacy: {
      read: [PERMISSIONS.VIEW_AD_ACCOUNTS],
    },
  },
  // Advertising sub-sections (detailed breakdown)
  {
    key: "advertising_ad_accounts_list",
    label: "Ad Accounts — List & Summary",
    group: "advertising",
    description: "View managed Meta ad accounts with summaries and filters.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "advertising_ad_accounts_manage",
    label: "Ad Accounts — Create/Edit/Delete",
    group: "advertising",
    description: "Create, update, delete ad accounts and manage assignments.",
    routeKeys: [],
    actions: ["view", "create", "update", "delete"],
    legacy: {},
  },
  {
    key: "advertising_ad_accounts_assign",
    label: "Ad Accounts — Assign/Unassign",
    group: "advertising",
    description: "Assign or unassign ad accounts to/from users.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "advertising_ad_accounts_topup",
    label: "Ad Account Top-Up",
    group: "advertising",
    description: "Top-up ad account balances and spend caps.",
    routeKeys: [],
    actions: ["view", "create"],
    legacy: {},
  },
  {
    key: "advertising_ad_accounts_import",
    label: "Ad Accounts — Import from Meta",
    group: "advertising",
    description: "Import and sync ad accounts from Meta Business Manager.",
    routeKeys: [],
    actions: ["view", "create", "update"],
    legacy: {},
  },
  {
    key: "advertising_ad_account_requests",
    label: "Ad Account Requests",
    group: "advertising",
    description: "Review and approve/reject customer ad account requests.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "advertising_platforms",
    label: "Platforms",
    group: "advertising",
    description: "Manage ad platform catalog (create, edit, delete, logos).",
    routeKeys: [],
    actions: ["view", "create", "update", "delete"],
    legacy: {},
  },
  {
    key: "advertising_product_types",
    label: "Product Types",
    group: "advertising",
    description: "Manage ad product type catalog.",
    routeKeys: [],
    actions: ["view", "create", "update", "delete"],
    legacy: {},
  },
  {
    key: "advertising_overview_dashboard",
    label: "Advertising — Overview Dashboard",
    group: "advertising",
    description: "Advertising management overview with KPIs.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "advertising_accounts_selector",
    label: "Advertising — Accounts Selector",
    group: "advertising",
    description: "Ad account selection and status view for campaigns/performance.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "advertising_assignments_manage",
    label: "Advertising — Assignments",
    group: "advertising",
    description: "Manage staff/customer ad account assignments.",
    routeKeys: [],
    actions: ["view", "create", "delete"],
    legacy: {},
  },
  {
    key: "advertising_campaigns_view",
    label: "Advertising — Campaigns View",
    group: "advertising",
    description: "View Meta campaign insights and listings.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "advertising_campaigns_status",
    label: "Advertising — Campaigns Status Actions",
    group: "advertising",
    description: "Update campaign status (pause/resume/delete).",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "advertising_performance",
    label: "Advertising — Performance Reports",
    group: "advertising",
    description: "Advertising performance and breakdown reports.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "advertising_settings",
    label: "Advertising — Settings",
    group: "advertising",
    description: "Advertising configuration settings.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "advertising_integration",
    label: "Advertising — Meta Integration",
    group: "advertising",
    description: "Meta integration status, connection test, and sync.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "advertising_sync_logs_view",
    label: "Advertising — Sync Logs View",
    group: "advertising",
    description: "View advertising sync activity logs.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "user_management",
    label: "User Management",
    group: "operations",
    description: "Staff and customer accounts, roles and balances.",
    routeKeys: ["user-management"],
    legacy: {
      read: [
        PERMISSIONS.VIEW_USERS,
        PERMISSIONS.CREATE_USERS,
        PERMISSIONS.MANAGE_USER_ROLES,
        PERMISSIONS.MANAGE_USER_BALANCE,
      ],
      create: [PERMISSIONS.CREATE_USERS],
      update: [
        PERMISSIONS.MANAGE_USER_ROLES,
        PERMISSIONS.MANAGE_USER_BALANCE,
      ],
    },
  },
  {
    key: "roles",
    label: "Roles & Permissions",
    group: "operations",
    description: "Role management and permission configuration.",
    routeKeys: ["roles"],
    legacy: {
      read: [PERMISSIONS.VIEW_ROLES, PERMISSIONS.MANAGE_ROLES],
      create: [PERMISSIONS.MANAGE_ROLES],
      update: [PERMISSIONS.MANAGE_ROLES],
      delete: [PERMISSIONS.MANAGE_ROLES],
    },
  },
  {
    key: "wallets",
    label: "Wallets",
    group: "operations",
    description: "Customer wallet balances and transactions.",
    routeKeys: ["wallets"],
    legacy: {
      read: [PERMISSIONS.VIEW_WALLETS, PERMISSIONS.MANAGE_WALLETS],
      create: [PERMISSIONS.MANAGE_WALLETS],
      update: [PERMISSIONS.MANAGE_WALLETS],
      delete: [PERMISSIONS.MANAGE_WALLETS],
    },
  },
  // Operations sub-sections (detailed breakdown)
  {
    key: "operations_users_list",
    label: "User Management — List & Search",
    group: "operations",
    description: "View, search, filter, and paginate staff and customer accounts.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "operations_users_create",
    label: "User Management — Create Users",
    group: "operations",
    description: "Create new user accounts with roles and initial balances.",
    routeKeys: [],
    actions: ["view", "create"],
    legacy: {},
  },
  {
    key: "operations_users_edit",
    label: "User Management — Edit Users",
    group: "operations",
    description: "Update user details, roles, balances, status, and customer type.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "operations_users_delete",
    label: "User Management — Delete Users",
    group: "operations",
    description: "Delete user accounts (admin only).",
    routeKeys: [],
    actions: ["view", "delete"],
    legacy: {},
  },
  {
    key: "operations_users_balance",
    label: "User Management — Balance Adjustments",
    group: "operations",
    description: "Manually adjust user available balance (USD/USDT).",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "operations_roles_list",
    label: "Roles & Permissions — List",
    group: "operations",
    description: "View all roles with user counts and permission summaries.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "operations_roles_create",
    label: "Roles & Permissions — Create Roles",
    group: "operations",
    description: "Create custom roles with granular permissions.",
    routeKeys: [],
    actions: ["view", "create"],
    legacy: {},
  },
  {
    key: "operations_roles_edit",
    label: "Roles & Permissions — Edit Roles",
    group: "operations",
    description: "Update role permissions, description, and Level 2 page access.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "operations_roles_delete",
    label: "Roles & Permissions — Delete Roles",
    group: "operations",
    description: "Delete custom roles (system roles protected).",
    routeKeys: [],
    actions: ["view", "delete"],
    legacy: {},
  },
  {
    key: "operations_wallets_list",
    label: "Wallets — List & Search",
    group: "operations",
    description: "View customer wallet balances, transactions, and filter.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "operations_wallets_manage",
    label: "Wallets — Adjust/Freeze",
    group: "operations",
    description: "Adjust wallet balances, freeze/unfreeze accounts.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "support_tickets",
    label: "Support Tickets",
    group: "support",
    description: "Customer support tickets, replies and statuses.",
    routeKeys: ["support-tickets"],
    legacy: {
      read: [PERMISSIONS.VIEW_TICKETS, PERMISSIONS.MANAGE_TICKETS],
      create: [PERMISSIONS.MANAGE_TICKETS],
      update: [PERMISSIONS.MANAGE_TICKETS],
    },
  },
  {
    key: "live_chat",
    label: "Live Chat",
    group: "support",
    description: "Customer live chat conversations with staff.",
    routeKeys: ["chat"],
    baseline: ["read", "create", "update", "delete"],
  },
  {
    key: "internal_chat",
    label: "Internal Chat",
    group: "support",
    description: "Staff-to-staff internal chat, calls and groups.",
    routeKeys: ["internal-chat"],
    baseline: ["read", "create", "update", "delete"],
  },
  // Support sub-sections (detailed breakdown)
  {
    key: "support_tickets_list",
    label: "Support Tickets — List & Search",
    group: "support",
    description: "View, search, filter, and paginate customer support tickets.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "support_tickets_reply",
    label: "Support Tickets — Reply",
    group: "support",
    description: "Reply to customer tickets and manage conversation.",
    routeKeys: [],
    actions: ["view", "create"],
    legacy: {},
  },
  {
    key: "support_tickets_status",
    label: "Support Tickets — Status Management",
    group: "support",
    description: "Update ticket status (open, pending, resolved, closed).",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "support_live_chat_list",
    label: "Live Chat — Conversations",
    group: "support",
    description: "View and manage live chat conversations with customers.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "support_live_chat_reply",
    label: "Live Chat — Send Messages",
    group: "support",
    description: "Send replies, attachments, and manage chat conversations.",
    routeKeys: [],
    actions: ["view", "create"],
    legacy: {},
  },
  {
    key: "support_live_chat_manage",
    label: "Live Chat — Assign/Transfer/Close",
    group: "support",
    description: "Assign conversations, transfer between staff, mark as read.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "support_internal_chat",
    label: "Internal Chat",
    group: "support",
    description: "Staff-to-staff chat, calls, groups, and file sharing.",
    routeKeys: [],
    actions: ["view", "create", "update", "delete"],
    legacy: {},
  },
  {
    key: "notices",
    label: "Notices & Announcements",
    group: "content",
    description: "Customer notices and announcements.",
    routeKeys: ["notices"],
    legacy: {
      read: [PERMISSIONS.VIEW_NOTICES, PERMISSIONS.MANAGE_NOTICES],
      create: [PERMISSIONS.MANAGE_NOTICES],
      update: [PERMISSIONS.MANAGE_NOTICES],
      delete: [PERMISSIONS.MANAGE_NOTICES],
    },
  },
  {
    key: "help_center_articles",
    label: "Help Center — Articles",
    group: "content",
    description: "Help center articles and article editor.",
    routeKeys: ["help-center-articles"],
  },
  {
    key: "help_center_categories",
    label: "Help Center — Categories",
    group: "content",
    description: "Help center category management.",
    routeKeys: ["help-center-categories"],
  },
  {
    key: "help_center_feedback",
    label: "Help Center — Feedback",
    group: "content",
    description: "Help center article feedback reports.",
    routeKeys: ["help-center-feedback"],
  },
  // Content sub-sections (detailed breakdown)
  {
    key: "content_notices_list",
    label: "Notices — List & Search",
    group: "content",
    description: "View, search, and filter customer notices and announcements.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "content_notices_create",
    label: "Notices — Create & Publish",
    group: "content",
    description: "Create new notices with rich content, scheduling, and targeting.",
    routeKeys: [],
    actions: ["view", "create"],
    legacy: {},
  },
  {
    key: "content_notices_edit",
    label: "Notices — Edit & Update",
    group: "content",
    description: "Update notice content, status, scheduling, and recipients.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "content_notices_delete",
    label: "Notices — Delete",
    group: "content",
    description: "Delete notices and manage recipients.",
    routeKeys: [],
    actions: ["view", "delete"],
    legacy: {},
  },
  {
    key: "content_help_center_articles_list",
    label: "Help Center — Articles List",
    group: "content",
    description: "View, search, and filter help center articles.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "content_help_center_articles_create",
    label: "Help Center — Create Articles",
    group: "content",
    description: "Create new help center articles with rich editor.",
    routeKeys: [],
    actions: ["view", "create"],
    legacy: {},
  },
  {
    key: "content_help_center_articles_edit",
    label: "Help Center — Edit Articles",
    group: "content",
    description: "Update article content, categories, status, and SEO.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "content_help_center_articles_delete",
    label: "Help Center — Delete Articles",
    group: "content",
    description: "Delete help center articles.",
    routeKeys: [],
    actions: ["view", "delete"],
    legacy: {},
  },
  {
    key: "content_help_center_categories",
    label: "Help Center — Categories",
    group: "content",
    description: "Manage help center categories (create, edit, delete, reorder).",
    routeKeys: [],
    actions: ["view", "create", "update", "delete"],
    legacy: {},
  },
  {
    key: "content_help_center_feedback",
    label: "Help Center — Feedback Reports",
    group: "content",
    description: "View customer feedback on help center articles.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "meta_api",
    label: "Meta API",
    group: "integrations",
    description: "Meta API settings and sync.",
    routeKeys: ["meta-api"],
    legacy: {
      read: [PERMISSIONS.VIEW_META_API, PERMISSIONS.MANAGE_META_API],
      create: [PERMISSIONS.MANAGE_META_API],
      update: [PERMISSIONS.MANAGE_META_API],
      delete: [PERMISSIONS.MANAGE_META_API],
    },
  },
  {
    key: "whatsapp",
    label: "WhatsApp API",
    group: "integrations",
    description: "WhatsApp notifications, settings and test messages.",
    routeKeys: ["whatsapp"],
    legacy: {
      read: [PERMISSIONS.VIEW_WHATSAPP, PERMISSIONS.MANAGE_WHATSAPP],
      create: [PERMISSIONS.MANAGE_WHATSAPP],
      update: [PERMISSIONS.MANAGE_WHATSAPP],
      delete: [PERMISSIONS.MANAGE_WHATSAPP],
    },
  },
  {
    key: "settings",
    label: "Settings",
    group: "integrations",
    description: "General site settings.",
    routeKeys: ["settings"],
    legacy: {
      read: [PERMISSIONS.VIEW_SETTINGS, PERMISSIONS.MANAGE_SETTINGS],
      create: [PERMISSIONS.MANAGE_SETTINGS],
      update: [PERMISSIONS.MANAGE_SETTINGS],
      delete: [PERMISSIONS.MANAGE_SETTINGS],
    },
  },
  // Integrations sub-sections (detailed breakdown)
  {
    key: "integrations_meta_api",
    label: "Meta API — Settings & Sync",
    group: "integrations",
    description: "Configure Meta API credentials, webhooks, and sync settings.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "integrations_meta_api_sync",
    label: "Meta API — Manual Sync",
    group: "integrations",
    description: "Trigger manual account fetch, spend sync, and test connections.",
    routeKeys: [],
    actions: ["view", "create", "update"],
    legacy: {},
  },
  {
    key: "integrations_whatsapp",
    label: "WhatsApp API — Settings",
    group: "integrations",
    description: "Configure WhatsApp Business API credentials and templates.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "integrations_whatsapp_test",
    label: "WhatsApp API — Test Messages",
    group: "integrations",
    description: "Send test WhatsApp messages to verify integration.",
    routeKeys: [],
    actions: ["view", "create"],
    legacy: {},
  },
  {
    key: "integrations_whatsapp_logs",
    label: "WhatsApp API — Logs",
    group: "integrations",
    description: "View WhatsApp message delivery logs and status.",
    routeKeys: [],
    actions: ["view"],
    legacy: {},
  },
  {
    key: "integrations_settings",
    label: "General Settings",
    group: "integrations",
    description: "Site-wide settings (branding, currencies, rates, features).",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "notifications",
    label: "Notifications",
    group: "personal",
    description: "Staff notification center.",
    routeKeys: ["notifications"],
    baseline: ["read", "update"],
  },
  {
    key: "my_account",
    label: "My Account",
    group: "personal",
    description: "Staff account, security and login sessions.",
    routeKeys: ["my-account"],
    baseline: ["read", "update"],
  },
  {
    key: "profile",
    label: "Profile",
    group: "personal",
    description: "Staff profile details.",
    routeKeys: ["profile"],
    baseline: ["read", "update"],
  },
  // Personal sub-sections (detailed breakdown)
  {
    key: "personal_notifications",
    label: "Notifications",
    group: "personal",
    description: "Staff notification center with read/unread management.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "personal_my_account",
    label: "My Account — Profile & Security",
    group: "personal",
    description: "View and update profile, password, and security settings.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "personal_login_sessions",
    label: "My Account — Login Sessions",
    group: "personal",
    description: "View active login sessions and revoke access.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
  {
    key: "personal_profile",
    label: "Profile Details",
    group: "personal",
    description: "View and edit profile information and avatar.",
    routeKeys: [],
    actions: ["view", "update"],
    legacy: {},
  },
];

export const RBAC_SECTION_GROUPS = (() => {
  const labels = {
    overview: "Overview",
    finance: "Deposits, Finance & Reports",
    advertising: "Ad Accounts & Advertising",
    operations: "Users, Roles & Wallets",
    support: "Support & Chat",
    content: "Notices & Help Center",
    integrations: "Integrations & Settings",
    personal: "My Account",
  };
  const order = [
    "overview",
    "finance",
    "advertising",
    "operations",
    "support",
    "content",
    "integrations",
    "personal",
  ];
  return order.map((key) => ({
    key,
    label: labels[key],
    sections: RBAC_SECTIONS.filter((s) => s.group === key).map((s) => {
      const sectionActions = s.actions || SECTION_ACTIONS;
      return {
        key: s.key,
        label: s.label,
        description: s.description || "",
        baselineActions: s.baseline || [],
        actions: sectionActions.map((action) => ({
          key: action,
          label: SECTION_ACTION_LABELS[action],
          permission: sectionActionKey(s.key, action),
          legacyAliases: s.legacy?.[action] || [],
        })),
      };
    }),
  }));
})();

export const ALL_SECTION_ACTIONS = RBAC_SECTIONS.flatMap((section) => {
  const sectionActions = section.actions || SECTION_ACTIONS;
  return sectionActions.map((action) => sectionActionKey(section.key, action));
});

export const ALL_PERMS = [...Object.values(PERMISSIONS), ...ALL_SECTION_ACTIONS];
const ALL_L2 = LEVEL2_ROUTES.map((r) => r.path);

// Derived lookup maps.
const SECTION_BY_KEY = new Map(RBAC_SECTIONS.map((s) => [s.key, s]));
const CANONICAL_KEY_META = new Map();
for (const section of RBAC_SECTIONS) {
  const sectionActions = section.actions || SECTION_ACTIONS;
  for (const action of sectionActions) {
    CANONICAL_KEY_META.set(sectionActionKey(section.key, action), {
      section: section.key,
      action,
    });
  }
}

const LEGACY_PERMISSION_SET = new Set(Object.values(PERMISSIONS));
const VALID_PERMISSION_SET = new Set([...ALL_PERMS, RBAC_SECTIONS_V2_MARKER]);

export const SECTION_LEGACY_ALIASES = Object.fromEntries(
  RBAC_SECTIONS.map((section) => [
    section.key,
    Object.fromEntries(
      SECTION_ACTIONS.map((action) => [action, [...(section.legacy?.[action] || [])]])
    ),
  ])
);

export const BASELINE_SECTION_ACTIONS = Object.fromEntries(
  RBAC_SECTIONS.map((section) => [section.key, [...(section.baseline || [])]])
);

// legacy permission -> array of { section, action } it grants
export const LEGACY_PERMISSION_EXPANSIONS = (() => {
  const map = new Map();
  for (const section of RBAC_SECTIONS) {
    for (const action of SECTION_ACTIONS) {
      const aliases = section.legacy?.[action] || [];
      for (const legacy of aliases) {
        if (!map.has(legacy)) map.set(legacy, []);
        const list = map.get(legacy);
        if (!list.some((entry) => entry.section === section.key && entry.action === action)) {
          list.push({ section: section.key, action });
        }
      }
    }
  }
  // Ensure every defined legacy permission has an entry (unmapped legacy keys
  // are preserved untouched during normalization).
  for (const legacy of LEGACY_PERMISSION_SET) {
    if (!map.has(legacy)) map.set(legacy, []);
  }
  return Object.fromEntries(map);
})();

export function isCanonicalSectionPermission(permission) {
  return typeof permission === "string" && CANONICAL_KEY_META.has(permission);
}

export function isLegacyPermission(permission) {
  return typeof permission === "string" && LEGACY_PERMISSION_SET.has(permission);
}

export function parseSectionActionKey(permission) {
  return CANONICAL_KEY_META.get(permission) || null;
}

export function getSectionDefinition(key) {
  return SECTION_BY_KEY.get(key) || null;
}

export function isV2Permissions(permissions) {
  return Array.isArray(permissions) && permissions.includes(RBAC_SECTIONS_V2_MARKER);
}

// Effective section actions for a stored permission array. Includes:
//  - explicit canonical keys
//  - legacy permission aliases (expanded to their mapped actions)
//  - baseline actions for legacy (pre-v2) roles
export function getEffectiveSectionActions(permissions, options = {}) {
  const { applyBaseline = true } = options;
  const list = Array.isArray(permissions) ? permissions.filter((p) => typeof p === "string") : [];
  const view = Object.fromEntries(RBAC_SECTIONS.map((s) => [s.key, new Set()]));

  for (const permission of list) {
    const meta = CANONICAL_KEY_META.get(permission);
    if (meta) {
      view[meta.section]?.add(meta.action);
      continue;
    }
    const expansion = LEGACY_PERMISSION_EXPANSIONS[permission];
    if (expansion) {
      for (const entry of expansion) view[entry.section]?.add(entry.action);
    }
  }

  const hasMarker = list.includes(RBAC_SECTIONS_V2_MARKER);
  if (applyBaseline && !hasMarker) {
    for (const section of RBAC_SECTIONS) {
      for (const action of section.baseline || []) view[section.key]?.add(action);
    }
  }

  return Object.fromEntries(
    Object.entries(view).map(([section, set]) => [
      section,
      SECTION_ACTIONS.filter((action) => set.has(action)),
    ])
  );
}

export function hasSectionPermissionInList(permissions, section, action, options = {}) {
  const list = Array.isArray(permissions) ? permissions : [];
  const sectionDef = SECTION_BY_KEY.get(section);
  const sectionActions = sectionDef?.actions || SECTION_ACTIONS;
  if (!sectionActions.includes(action) || !SECTION_BY_KEY.has(section)) return false;
  const key = sectionActionKey(section, action);
  if (list.includes(key)) return true;
  const aliases = SECTION_LEGACY_ALIASES[section]?.[action] || [];
  if (aliases.some((legacy) => list.includes(legacy))) return true;
  const { applyBaseline = true } = options;
  if (
    applyBaseline &&
    !list.includes(RBAC_SECTIONS_V2_MARKER) &&
    (BASELINE_SECTION_ACTIONS[section] || []).includes(action)
  ) {
    return true;
  }
  return false;
}

// Resolve either a legacy permission key or a canonical section-CRUD key
// against a raw permission list.
export function hasPermissionInList(permissions, permission, options = {}) {
  const list = Array.isArray(permissions) ? permissions : [];
  if (typeof permission !== "string" || !permission) return false;
  if (permission === RBAC_SECTIONS_V2_MARKER) return list.includes(permission);
  const meta = CANONICAL_KEY_META.get(permission);
  if (meta) {
    return hasSectionPermissionInList(list, meta.section, meta.action, options);
  }
  if (list.includes(permission)) return true;
  const expansion = LEGACY_PERMISSION_EXPANSIONS[permission];
  if (expansion && expansion.length > 0) {
    return expansion.some((entry) =>
      hasSectionPermissionInList(list, entry.section, entry.action, options)
    );
  }
  return false;
}

// Normalize a permissions array submitted from the section CRUD editor.
// `inputPermissions` contains canonical keys + the v2 marker (and optionally
// legacy keys). Legacy keys already stored on the role are preserved only when
// every section action they mapped to is still selected. Unmapped legacy keys
// are preserved untouched.
export function normalizeRolePermissions(inputPermissions, options = {}) {
  const { previousPermissions = [] } = options;
  const input = (Array.isArray(inputPermissions) ? inputPermissions : []).filter(
    (permission) => typeof permission === "string" && VALID_PERMISSION_SET.has(permission)
  );

  const selectedActions = new Set();
  for (const permission of input) {
    const meta = CANONICAL_KEY_META.get(permission);
    if (meta) {
      selectedActions.add(sectionActionKey(meta.section, meta.action));
      continue;
    }
    if (LEGACY_PERMISSION_SET.has(permission)) {
      for (const entry of LEGACY_PERMISSION_EXPANSIONS[permission] || []) {
        selectedActions.add(sectionActionKey(entry.section, entry.action));
      }
    }
  }

  // Keep only real canonical keys that exist in the catalog.
  const canonical = ALL_SECTION_ACTIONS.filter((key) => selectedActions.has(key));

  const previous = (Array.isArray(previousPermissions) ? previousPermissions : []).filter(
    (permission) => typeof permission === "string" && LEGACY_PERMISSION_SET.has(permission)
  );
  const candidateLegacy = [...new Set([...previous, ...input.filter((p) => LEGACY_PERMISSION_SET.has(p))])];
  const preservedLegacy = candidateLegacy.filter((legacy) => {
    const expansion = LEGACY_PERMISSION_EXPANSIONS[legacy] || [];
    if (expansion.length === 0) return true;
    return expansion.every((entry) =>
      selectedActions.has(sectionActionKey(entry.section, entry.action))
    );
  });

  const legacyOrdered = Object.values(PERMISSIONS).filter((legacy) =>
    preservedLegacy.includes(legacy)
  );

  return [RBAC_SECTIONS_V2_MARKER, ...canonical, ...legacyOrdered];
}

const OPS_PERMS = [
  PERMISSIONS.VIEW_AD_ACCOUNTS,
  PERMISSIONS.MANAGE_AD_ACCOUNTS,
  PERMISSIONS.ASSIGN_AD_ACCOUNTS,
  PERMISSIONS.VIEW_AD_INSIGHTS,
  PERMISSIONS.VIEW_TOPUP_INSIGHTS,
  PERMISSIONS.VIEW_TOPUP_RECORDS,
  PERMISSIONS.VIEW_USERS,
  PERMISSIONS.CREATE_USERS,
  PERMISSIONS.MANAGE_USER_BALANCE,
  PERMISSIONS.VIEW_DEPOSITS,
  PERMISSIONS.APPROVE_DEPOSITS,
  PERMISSIONS.REJECT_DEPOSITS,
  PERMISSIONS.VIEW_WITHDRAWALS,
  PERMISSIONS.APPROVE_WITHDRAWALS,
  PERMISSIONS.REJECT_WITHDRAWALS,
  PERMISSIONS.VIEW_PAYMENT_METHODS,
  PERMISSIONS.MANAGE_PAYMENT_METHODS,
  PERMISSIONS.VIEW_BALANCE_LOGS,
  PERMISSIONS.VIEW_TICKETS,
  PERMISSIONS.MANAGE_TICKETS,
  PERMISSIONS.UNLIMITED_BALANCE,
  PERMISSIONS.VIEW_AD_ACCOUNTS_TOPUP,
  PERMISSIONS.VIEW_AD_ACCOUNT_REQUESTS,
  PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS,
  PERMISSIONS.VIEW_NOTICES,
  PERMISSIONS.MANAGE_NOTICES,
  PERMISSIONS.VIEW_WALLETS,
  PERMISSIONS.MANAGE_WALLETS,
];

const OPS_L2 = [
  "/",
  "/customers",
  "/sales",
  "/sale-setup",
  "/topups",
  "/refund",
  "/ad-accounts",
  "/series",
  "/cards",
  "/platforms",
  "/wallets",
  "/vendors",
  "/invoices",
  "/reports",
  "/insights",
  "/office-expense",
  "/office-expense/entry",
  "/office-expense/wallet",
];

// Default seed for every role. `level2Routes: null` means unrestricted
// (legacy behaviour); an array means strictly enforced page access.
export const SYSTEM_ROLE_DEFAULTS = [
  {
    key: "admin",
    name: "Admin",
    label: "Admin",
    description: "Full access to every Level 1 module and every Level 2 page.",
    permissions: ALL_PERMS,
    level2Routes: ALL_L2,
    isSystem: true,
  },
  {
    key: "director",
    name: "Director",
    label: "Director",
    description: "Executive oversight — full operational access and approvals.",
    permissions: ALL_PERMS,
    level2Routes: ALL_L2,
    isSystem: true,
  },
  {
    key: "hr",
    name: "HR",
    label: "HR",
    description: "People management — users, roles visibility, tickets and reports.",
    permissions: [
      PERMISSIONS.VIEW_USERS,
      PERMISSIONS.CREATE_USERS,
      PERMISSIONS.MANAGE_USER_ROLES,
      PERMISSIONS.VIEW_ROLES,
      PERMISSIONS.VIEW_TICKETS,
      PERMISSIONS.MANAGE_TICKETS,
      PERMISSIONS.VIEW_REPORTS,
      PERMISSIONS.VIEW_AD_ACCOUNTS,
      PERMISSIONS.VIEW_AD_INSIGHTS,
      PERMISSIONS.VIEW_NOTICES,
    ],
    level2Routes: ["/", "/customers", "/reports", "/insights", "/invoices"],
    isSystem: true,
  },
  {
    key: "key_manager",
    name: "Key Manager",
    label: "Key Manager",
    description: "Day-to-day operations — accounts, deposits, users and balances.",
    permissions: OPS_PERMS,
    level2Routes: OPS_L2,
    isSystem: true,
  },
  {
    key: "accounts_manager",
    name: "Accounts Manager",
    label: "Accounts Manager",
    description: "Money operations — deposits, withdrawals, balances and expenses.",
    permissions: OPS_PERMS,
    level2Routes: OPS_L2,
    isSystem: true,
  },
  {
    key: "approval_manager",
    name: "Approval Manager",
    label: "Approval Manager",
    description: "Final approvals — deposits, withdrawals, top-ups and refunds.",
    permissions: [
      PERMISSIONS.VIEW_USERS,
      PERMISSIONS.VIEW_AD_ACCOUNTS,
      PERMISSIONS.VIEW_AD_INSIGHTS,
      PERMISSIONS.VIEW_TOPUP_INSIGHTS,
      PERMISSIONS.VIEW_TOPUP_RECORDS,
      PERMISSIONS.VIEW_DEPOSITS,
      PERMISSIONS.APPROVE_DEPOSITS,
      PERMISSIONS.REJECT_DEPOSITS,
      PERMISSIONS.VIEW_WITHDRAWALS,
      PERMISSIONS.APPROVE_WITHDRAWALS,
      PERMISSIONS.REJECT_WITHDRAWALS,
      PERMISSIONS.VIEW_BALANCE_LOGS,
      PERMISSIONS.VIEW_REPORTS,
      PERMISSIONS.VIEW_TICKETS,
      PERMISSIONS.VIEW_AD_ACCOUNTS_TOPUP,
      PERMISSIONS.VIEW_AD_ACCOUNT_REQUESTS,
      PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS,
      PERMISSIONS.VIEW_NOTICES,
      PERMISSIONS.VIEW_WALLETS,
    ],
    level2Routes: [
      "/",
      "/topups",
      "/refund",
      "/invoices",
      "/reports",
      "/insights",
      "/customers",
      "/office-expense",
      "/office-expense/entry",
      "/office-expense/wallet",
    ],
    isSystem: true,
  },
  {
    key: "support_executive",
    name: "Support Executive",
    label: "Support Executive",
    description: "Customer support — read-only accounts plus ticket handling.",
    permissions: [
      PERMISSIONS.VIEW_AD_ACCOUNTS,
      PERMISSIONS.VIEW_AD_INSIGHTS,
      PERMISSIONS.VIEW_TICKETS,
      PERMISSIONS.MANAGE_TICKETS,
      PERMISSIONS.VIEW_TOPUP_RECORDS,
      PERMISSIONS.VIEW_AD_ACCOUNT_REQUESTS,
      PERMISSIONS.VIEW_NOTICES,
    ],
    level2Routes: ["/", "/customers", "/ad-accounts", "/series", "/cards", "/invoices", "/vendors", "/topups"],
    isSystem: true,
  },
  {
    key: "technical_manager",
    name: "Technical Manager",
    label: "Technical Manager",
    description: "Legacy technical role — kept for backward compatibility.",
    permissions: [
      PERMISSIONS.VIEW_AD_ACCOUNTS,
      PERMISSIONS.VIEW_AD_INSIGHTS,
      PERMISSIONS.VIEW_TOPUP_RECORDS,
      PERMISSIONS.VIEW_TICKETS,
      PERMISSIONS.MANAGE_TICKETS,
      PERMISSIONS.VIEW_NOTICES,
    ],
    level2Routes: ["/", "/ad-accounts", "/insights", "/topups"],
    isSystem: false,
  },
  {
    key: "customer",
    name: "Customer",
    label: "Customer",
    description: "Default role for self-registered users — no staff access.",
    permissions: [],
    level2Routes: null,
    isSystem: false,
  },
];

export function getRoleDefault(key) {
  return SYSTEM_ROLE_DEFAULTS.find((r) => r.key === key) || null;
}

export function isValidPermission(permission) {
  return typeof permission === "string" && VALID_PERMISSION_SET.has(permission);
}

export function isValidLevel2Route(path) {
  return ALL_L2.includes(path);
}

export function roleLabel(key) {
  return ROLE_LABELS[key] || key || "Customer";
}
