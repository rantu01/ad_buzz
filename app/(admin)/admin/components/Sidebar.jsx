"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";
import {
  LayoutGrid,
  Users,
  User,
  X,
  DollarSign,
  History,
  Megaphone,
  RefreshCw,
  MessageSquare,
  BarChart3,
  Settings,
  LifeBuoy,
  TrendingUp,
  CreditCard,
  ArrowUpCircle,
  ShieldCheck,
  ChevronDown,
  Bell,
  BellRing,
  CircleHelp,
  MessageCircle,
  ClipboardList,
  Layers,
  Wallet,
} from "lucide-react";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { authFetch } from "@/lib/authFetch";
import { useAdmin } from "./AdminProvider";
import { useTicketAlerts } from "./TicketAlertProvider";
import { useDepositAlerts } from "./DepositAlertProvider";
import { useNotifications } from "./NotificationProvider";
import { getAllowedRoutes, hasSectionPermission } from "@/lib/permissions";
import { adminFetch } from "@/lib/adminFetch";
import useSSE from "@/app/Component/Hooks/useSSE";
import { useAdvertisingPrefetch } from "@/app/Component/Advertising/useAdvertising";

const NAV_STRUCTURE = [
  {
    type: "link",
    label: "Overview",
    href: "/admin",
    key: "overview",
    icon: LayoutGrid,
  },
  {
    type: "group",
    id: "verification",
    label: "Verification",
    icon: ShieldCheck,
    children: [
      { label: "Deposits Verifications", href: "/admin/deposits", key: "deposits", icon: DollarSign },
      { label: "Refund Verifications", href: "/admin/refund-verifications", key: "refund-verifications", icon: History },
    ],
  },
  {
    type: "link",
    label: "Ad Account Topup",
    href: "/admin/ad-accounts-topup",
    key: "ad-accounts-topup",
    icon: ArrowUpCircle,
  },
  {
    type: "link",
    label: "User Management",
    href: "/admin/user-management",
    key: "user-management",
    icon: Users,
  },
  {
    type: "link",
    label: "Wallets",
    href: "/admin/wallets",
    key: "wallets",
    icon: Wallet,
    prefix: true,
  },
  {
    type: "group",
    id: "ad-account-request",
    label: "Ad Account Request",
    icon: ClipboardList,
    children: [
      { label: "Account Requests", href: "/admin/ad-account-requests", key: "ad-account-requests", icon: ClipboardList },
      { label: "Platform", href: "/admin/platforms", key: "platforms", icon: Megaphone },
      { label: "Product Type", href: "/admin/product-types", key: "product-types", icon: Layers },
    ],
  },
  {
    type: "group",
    id: "advertising",
    label: "Advertising",
    icon: Megaphone,
    gateKey: "advertising",
    children: [
      {
        label: "Overview",
        href: "/admin/advertising/overview",
        key: "advertising-overview",
        prefix: true,
        variant: "dot",
        prefetchUrl: "/api/admin/advertising/overview?range=last_30d&section=summary",
      },
      {
        label: "Accounts",
        href: "/admin/advertising/accounts",
        key: "advertising-accounts",
        prefix: true,
        variant: "dot",
        prefetchUrl: "/api/admin/advertising/accounts?limit=500",
      },
      {
        label: "Assignments",
        href: "/admin/advertising/assignments",
        key: "advertising-assignments",
        prefix: true,
        variant: "dot",
        prefetchUrl: "/api/admin/advertising/accounts?limit=500",
      },
      {
        label: "Campaigns",
        href: "/admin/advertising/campaigns",
        key: "advertising-campaigns",
        prefix: true,
        variant: "dot",
      },
      {
        label: "Performance",
        href: "/admin/advertising/performance",
        key: "advertising-performance",
        prefix: true,
        variant: "dot",
      },
      {
        label: "Settings",
        href: "/admin/advertising/settings",
        key: "advertising-settings",
        prefix: true,
        variant: "dot",
        prefetchUrl: "/api/admin/advertising/accounts?limit=500",
      },
      {
        label: "Integration",
        href: "/admin/advertising/integration",
        key: "advertising-integration",
        prefix: true,
        variant: "dot",
      },
      {
        label: "Sync Logs",
        href: "/admin/advertising/sync-logs",
        key: "advertising-sync-logs",
        prefix: true,
        variant: "dot",
      },
    ],
  },
  {
    type: "link",
    label: "Live Chat",
    href: "/admin/chat",
    key: "chat",
    icon: MessageCircle,
  },
  {
    type: "link",
    label: "Payment Gateway",
    href: "/admin/payment-methods",
    key: "payment-methods",
    icon: CreditCard,
  },
  {
    type: "group",
    id: "report-insights",
    label: "Report & Insights",
    icon: BarChart3,
    children: [
      { label: "Overview", href: "/admin/reports/overview", key: "reports", icon: BarChart3 },
      { label: "Ad Account Management", href: "/admin/ad-accounts", key: "ad-accounts", icon: Megaphone },
      { label: "Ad Accounts Summary", href: "/admin/ad-accounts/summary", key: "ad-accounts", icon: Layers },
      { label: "Topup Summary", href: "/admin/top-up-insights/summary", key: "top-up-insights", icon: TrendingUp },
      { label: "Topup Insights", href: "/admin/top-up-insights", key: "top-up-insights", icon: BarChart3 },
      { label: "Balance Logs", href: "/admin/balance-logs", key: "balance-logs", icon: History },
    ],
  },
  {
    type: "group",
    id: "help-support",
    label: "Help & Support",
    icon: LifeBuoy,
    children: [
      { label: "Support Tickets", href: "/admin/support-tickets", key: "support-tickets", icon: LifeBuoy },
      {
        label: "Help Center",
        href: "/admin/help-center",
        children: [
          { label: "All Articles", href: "/admin/help-center", key: "help-center-articles", prefix: true, variant: "dot" },
          { label: "Create Article", href: "/admin/help-center/new", key: "help-center-articles", section: "help_center_articles", action: "create", prefix: true, variant: "dot" },
          { label: "Categories", href: "/admin/help-center/categories", key: "help-center-categories", prefix: true, variant: "dot" },
          { label: "Feedback", href: "/admin/help-center/feedback", key: "help-center-feedback", prefix: true, variant: "dot" },
        ],
      },
      { label: "Notices", href: "/admin/notices", key: "notices", icon: BellRing },
    ],
  },
  {
    type: "group",
    id: "settings",
    label: "Settings",
    icon: Settings,
    children: [
      { label: "General", href: "/admin/settings", key: "settings", icon: Settings },
      { label: "Roles & Permissions", href: "/admin/roles", key: "roles", icon: ShieldCheck },
      { label: "Meta API", href: "/admin/meta-api", key: "meta-api", icon: RefreshCw },
      { label: "WhatsApp API", href: "/admin/whatsapp", key: "whatsapp", icon: MessageSquare },
    ],
  },
  {
    type: "link",
    label: "Notifications",
    href: "/admin/notifications",
    key: "notifications",
    icon: Bell,
  },
  {
    type: "link",
    label: "My Account",
    href: "/admin/my-account",
    key: "my-account",
    icon: User,
  },
  // {
  //   type: "link",
  //   label: "Internal Chat",
  //   href: "/admin/internal-chat",
  //   key: "internal-chat",
  //   icon: MessageSquare,
  // },
  {
    type: "link",
    label: "Profile",
    href: "/admin/profile",
    key: "profile",
    icon: User,
  },
];

function matchesPath(pathname, href, prefix = false) {
  if (!href) return false;
  if (pathname === href || pathname === `${href}/`) return true;
  return Boolean(prefix) && pathname.startsWith(`${href}/`);
}

function childIsActive(pathname, child, siblings = []) {
  if (!matchesPath(pathname, child.href, child.prefix)) return false;
  if (!child.prefix) return true;
  // Prefer the most specific matching sibling (e.g. "Create Article" over
  // the "All Articles" root on /admin/help-center/new).
  return !siblings.some(
    (sibling) =>
      sibling !== child &&
      sibling.href &&
      sibling.href !== child.href &&
      sibling.href.startsWith(`${child.href}/`) &&
      matchesPath(pathname, sibling.href, sibling.prefix)
  );
}

function isEntryActive(pathname, entry, siblings = []) {
  if (entry.children) {
    const selfActive = Boolean(entry.href) && matchesPath(pathname, entry.href, entry.prefix);
    return selfActive || entry.children.some((child) => isEntryActive(pathname, child, entry.children));
  }
  return childIsActive(pathname, entry, siblings);
}

function sumBadges(children, badgeFor) {
  return children.reduce((total, child) => {
    if (child.children) return total + sumBadges(child.children, badgeFor);
    return total + (child.key ? badgeFor(child.key) : 0);
  }, 0);
}

function Badge({ count }) {
  if (!count || count <= 0) return null;
  return (
    <span className="ml-auto flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white tabular-nums">
      {count > 99 ? "99+" : count}
    </span>
  );
}

function SidebarSubGroup({ entry, pathname, secondary, badgeFor, onNavigate }) {
  const [open, setOpen] = React.useState(false);
  const active = entry.children.some((child) => isEntryActive(pathname, child, entry.children));
  const expanded = open || active;
  const totalBadge = sumBadges(entry.children, badgeFor);
  const panelId = `admin-sidebar-subgroup-${entry.label.replace(/\s+/g, "-").toLowerCase()}`;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={expanded}
        aria-controls={panelId}
        className={`group flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${
          active ? "text-white shadow-lg" : "text-white/60 hover:bg-white/8 hover:text-white"
        }`}
        style={active ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}
      >
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
            active ? "bg-white/20" : "bg-white/10 group-hover:bg-white/15"
          }`}
        >
          <CircleHelp size={16} />
        </span>
        <span className="flex-1 text-left">{entry.label}</span>
        <Badge count={totalBadge} />
        <ChevronDown
          size={15}
          className={`shrink-0 transition-transform duration-200 ${expanded ? "rotate-0" : "-rotate-90"}`}
        />
      </button>
      <div
        id={panelId}
        className={`grid transition-all duration-200 ease-in-out ${
          expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <div className="ml-3 mt-1 space-y-1 border-l-2 border-white/10 pl-4">
            {entry.children.map((child) => {
              const childActive = childIsActive(pathname, child, entry.children);
              return (
                <Link
                  key={child.href}
                  href={child.href}
                  aria-current={childActive ? "page" : undefined}
                  onClick={onNavigate}
                  className={`group flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${
                    childActive
                      ? "text-white shadow-lg"
                      : "text-white/60 hover:bg-white/8 hover:text-white"
                  }`}
                  style={childActive ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${childActive ? "bg-white" : "bg-white/40"}`}
                  />
                  <span>{child.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function SidebarGroup({ group, pathname, isOverview, secondary, badgeFor, onNavigate, prefetchAdvertising }) {
  const [open, setOpen] = React.useState(false);
  const active = group.children.some((child) => isEntryActive(pathname, child, group.children));
  const expanded = open || active;
  const totalBadge = sumBadges(group.children, badgeFor);
  const panelId = `admin-sidebar-group-${group.id}`;
  const Icon = group.icon || LayoutGrid;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={expanded}
        aria-controls={panelId}
        className={`group flex w-full items-center gap-3 ${
          isOverview ? "rounded-xl px-3.5 py-2.5" : "rounded-2xl px-4 py-3"
        } text-sm font-medium transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${
          active ? "text-white shadow-lg" : "text-white/70 hover:bg-white/8 hover:text-white"
        }`}
        style={active ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}
      >
        <span
          className={`flex ${isOverview ? "h-8 w-8" : "h-9 w-9"} shrink-0 items-center justify-center rounded-xl transition-colors ${
            active ? "bg-white/20 text-white" : "bg-white/10 group-hover:bg-white/15"
          }`}
        >
          <Icon size={isOverview ? 17 : 18} />
        </span>
        <span className="flex-1 text-left">{group.label}</span>
        <Badge count={totalBadge} />
        <ChevronDown
          size={16}
          className={`shrink-0 transition-transform duration-200 ${expanded ? "rotate-0" : "-rotate-90"}`}
        />
      </button>
      <div
        id={panelId}
        className={`grid transition-all duration-200 ease-in-out ${
          expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <div className="ml-4 mt-1 space-y-1 border-l-2 border-white/10 pl-6">
            {group.children.map((child) => {
              if (child.children) {
                return (
                  <SidebarSubGroup
                    key={child.href || child.label}
                    entry={child}
                    pathname={pathname}
                    secondary={secondary}
                    badgeFor={badgeFor}
                    onNavigate={onNavigate}
                  />
                );
              }

              const childActive = childIsActive(pathname, child, group.children);
              const ChildIcon = child.icon || LayoutGrid;
              const badge = child.key ? badgeFor(child.key) : 0;

              if (child.variant === "dot") {
                return (
                  <Link
                    key={child.href}
                    href={child.href}
                    aria-current={childActive ? "page" : undefined}
                    onMouseEnter={child.prefetchUrl ? () => prefetchAdvertising(child.prefetchUrl) : undefined}
                    onClick={onNavigate}
                    className={`group flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${
                      childActive ? "text-white shadow-lg" : "text-white/60 hover:bg-white/8 hover:text-white"
                    }`}
                    style={childActive ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${childActive ? "bg-white" : "bg-white/40"}`}
                    />
                    <span className="flex-1">{child.label}</span>
                    <Badge count={badge} />
                  </Link>
                );
              }

              return (
                <Link
                  key={child.href}
                  href={child.href}
                  aria-current={childActive ? "page" : undefined}
                  onClick={onNavigate}
                  className={`group flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${
                    childActive ? "text-white shadow-lg" : "text-white/60 hover:bg-white/8 hover:text-white"
                  }`}
                  style={childActive ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      childActive ? "bg-white/20" : "bg-white/10 group-hover:bg-white/15"
                    }`}
                  >
                    <ChildIcon size={16} />
                  </span>
                  <span className="flex-1 truncate">{child.label}</span>
                  <Badge count={badge} />
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DashboardSidebar({ open, onClose, isOverview = false }) {
  const pathname = usePathname();
  const settings = useSettings();
  const { profile, access } = useAdmin();
  const prefetchAdvertising = useAdvertisingPrefetch();
  const { unread } = useTicketAlerts();
  const { pending: pendingDeposits } = useDepositAlerts();
  const { unread: notifUnread, requestUnread } = useNotifications();
  const [chatUnread, setChatUnread] = React.useState(0);
  const [internalUnread, setInternalUnread] = React.useState(0);
  const role = profile?.role || "customer";
  const livePerms = access?.permissions;
  const canChatRead = hasSectionPermission(role, "live_chat", "read", livePerms);
  const canInternalChatRead = hasSectionPermission(role, "internal_chat", "read", livePerms);

  React.useEffect(() => {
    if (!profile?.uid) return;
    const loadChat = () => {
      if (!canChatRead) {
        setChatUnread(0);
        return;
      }
      adminFetch(`/api/admin/chat/unread?uid=${encodeURIComponent(profile.uid)}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.success) setChatUnread(d.unread || 0);
        })
        .catch(() => {});
    };
    const loadInternal = async () => {
      if (!canInternalChatRead) {
        setInternalUnread(0);
        return;
      }
      try {
        const res = await adminFetch("/api/internal-chat/unread");
        const data = await res.json();
        if (data.success) setInternalUnread(data.unread || 0);
      } catch {}
    };
    loadChat();
    loadInternal();
  }, [profile?.uid, canChatRead, canInternalChatRead]);

  useSSE({
    uid: profile?.uid,
    channels: [],
    onEvent: (type) => {
      if (type === "internal:message" || type === "internal:read" || type === "internal:call") {
        if (!canInternalChatRead) return;
        adminFetch("/api/internal-chat/unread")
          .then((r) => r.json())
          .then((d) => {
            if (d.success) setInternalUnread(d.unread || 0);
          })
          .catch(() => {});
        return;
      }
      if (type !== "chat:message" && type !== "chat:read") return;
      if (!canChatRead) return;
      adminFetch(`/api/admin/chat/unread?uid=${encodeURIComponent(profile.uid)}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.success) setChatUnread(d.unread || 0);
        })
        .catch(() => {});
    },
    onReconnect: () => {
      if (canChatRead) {
        adminFetch(`/api/admin/chat/unread?uid=${encodeURIComponent(profile.uid)}`)
          .then((r) => r.json())
          .then((d) => {
            if (d.success) setChatUnread(d.unread || 0);
          })
          .catch(() => {});
      }
      if (canInternalChatRead) {
        adminFetch("/api/internal-chat/unread")
          .then((r) => r.json())
          .then((d) => {
            if (d.success) setInternalUnread(d.unread || 0);
          })
          .catch(() => {});
      }
    },
  });

  const badgeFor = (key) => {
    if (key === "support-tickets") return unread;
    if (key === "deposits") return pendingDeposits;
    if (key === "notifications") return notifUnread;
    if (key === "chat") return chatUnread;
    if (key === "internal-chat") return internalUnread;
    if (key === "ad-account-requests") return requestUnread || 0;
    return 0;
  };

  const logo = settings?.logo || "/logo.jpeg";
  const secondary = settings?.secondaryColor || "#F48E2B";
  const allowed = getAllowedRoutes(role, livePerms);
  const allowedSet = new Set(allowed);

  const hasAction = (item) =>
    !item.section ||
    !item.action ||
    hasSectionPermission(role, item.section, item.action, livePerms);

  const canSee = (item) => {
    if (!hasAction(item)) return false;
    if (item.adminOnly) return role === "admin";
    if (item.gateKey) return allowedSet.has(item.gateKey);
    return item.key ? allowedSet.has(item.key) : true;
  };

  const filterEntries = (entries) =>
    entries
      .map((entry) => {
        if (!hasAction(entry)) return null;
        if (entry.adminOnly && role !== "admin") return null;
        if (entry.gateKey && !allowedSet.has(entry.gateKey)) return null;
        if (entry.children) {
          const children = filterEntries(entry.children);
          if (children.length === 0) return null;
          return { ...entry, children };
        }
        return canSee(entry) ? entry : null;
      })
      .filter(Boolean);

  const visibleNav = filterEntries(NAV_STRUCTURE);

  const handleNavigate = () => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) onClose?.();
  };

  const renderNavItem = (item) => {
    const active = matchesPath(pathname, item.href, Boolean(item.prefix));
    const Icon = item.icon || LayoutGrid;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`group flex items-center gap-3 ${
          isOverview ? "rounded-xl px-3.5 py-2.5" : "rounded-2xl px-4 py-3"
        } text-sm font-medium transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${
          active ? "text-white shadow-lg" : "text-white/70 hover:bg-white/8 hover:text-white"
        }`}
        style={active ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}
        onClick={handleNavigate}
      >
        <span
          className={`flex ${isOverview ? "h-8 w-8" : "h-9 w-9"} shrink-0 items-center justify-center rounded-xl transition-colors ${
            active ? "bg-white/20 text-white" : "bg-white/10 group-hover:bg-white/15"
          }`}
        >
          <Icon size={isOverview ? 17 : 18} />
        </span>
        <span className="truncate">{item.label}</span>
        <Badge count={badgeFor(item.key)} />
      </Link>
    );
  };

  return (
    <>
      <div
        className={`fixed inset-0 z-30 bg-slate-950/50 transition-opacity duration-200 lg:hidden ${
          open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={onClose}
      />
      <aside
        className={`admin-sidebar-aside fixed left-0 top-0 z-40 flex h-full w-72 flex-col border-r border-white/10 bg-gradient-to-b from-[#101828] via-[#0F172A] to-[#111827] text-white shadow-2xl transition-transform duration-300 lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div
          className={`flex items-center justify-between border-b border-white/10 ${
            isOverview ? "px-5 py-4" : "px-6 py-5"
          }`}
        >
          <Link
            href="/admin"
            className="flex items-center gap-3 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt="Adsbuzz" className="h-8 w-auto" />
          </Link>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        <div className={isOverview ? "px-4 pt-4 pb-3" : "px-6 py-5"}>
          {/* Level Switcher */}
          <div className={isOverview ? "" : "px-3 pt-3"}>
            <div
              className={`flex items-center gap-1 rounded-xl p-1 ${
                isOverview
                  ? "border border-white/10 bg-slate-800/90 shadow-inner"
                  : "border border-slate-700 bg-slate-800"
              }`}
            >
              {/* Level 1 */}
              <button
                className={`flex-1 cursor-default rounded-lg py-2 text-xs font-bold text-white shadow-md ${
                  isOverview ? "" : "bg-orange-500"
                }`}
                style={
                  isOverview
                    ? { backgroundColor: secondary, boxShadow: `0 2px 10px ${secondary}40` }
                    : undefined
                }
                title="Current Level"
                aria-current="page"
              >
                Portal
              </button>

              {/* Level 2 */}
              <button
                onClick={() => {
                  window.location.href = "https://apps2.adsbuzzbd.com/";
                }}
                className="flex-1 cursor-pointer rounded-lg py-2 text-xs font-bold text-slate-400 transition-all duration-200 hover:bg-slate-700 hover:text-white"
                title="Go to Level 2"
              >
                ERP
              </button>
            </div>
          </div>
        </div>

        <nav
          aria-label="Admin navigation"
          className="admin-sidebar-nav min-h-0 flex-1 overflow-y-auto px-4 pb-6"
        >
          <p
            className={`px-2 ${
              isOverview
                ? "pb-2.5 text-[11px] tracking-[0.22em] text-white/45"
                : "pb-3 text-xs tracking-[0.3em] text-white/40"
            } font-semibold uppercase`}
          >
            Navigation
          </p>
          <div className="space-y-1">
            {visibleNav.map((item) =>
              item.type === "group" ? (
                <SidebarGroup
                  key={item.id}
                  group={item}
                  pathname={pathname}
                  isOverview={isOverview}
                  secondary={secondary}
                  badgeFor={badgeFor}
                  onNavigate={handleNavigate}
                  prefetchAdvertising={prefetchAdvertising}
                />
              ) : (
                renderNavItem(item)
              )
            )}
          </div>
        </nav>
      </aside>
    </>
  );
}
