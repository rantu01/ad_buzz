"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";
import { LayoutGrid, Users, User, X, DollarSign, History, Megaphone, RefreshCw, MessageSquare, BarChart3, Settings, LifeBuoy, TrendingUp, CreditCard, ArrowUpCircle, ShieldCheck, ChevronDown, Bell, BellRing, CircleHelp, MessageCircle, ClipboardList, Layers } from "lucide-react";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { authFetch } from "@/lib/authFetch";
import { useAdmin } from "./AdminProvider";
import { useTicketAlerts } from "./TicketAlertProvider";
import { useDepositAlerts } from "./DepositAlertProvider";
import { useNotifications } from "./NotificationProvider";
import { getAllowedRoutes } from "@/lib/permissions";
import useSSE from "@/app/Component/Hooks/useSSE";
import { useAdvertisingPrefetch } from "@/app/Component/Advertising/useAdvertising";

const ICON_MAP = {
  overview: LayoutGrid,
  deposits: DollarSign,
  "ad-accounts": Megaphone,
  "user-management": Users,
  "payment-methods": CreditCard,
  "support-tickets": LifeBuoy,
  "chat": MessageCircle,
  "internal-chat": MessageSquare,
  "balance-logs": History,
  "top-up-insights": TrendingUp,
  "ad-accounts-topup": ArrowUpCircle,
  "ad-account-requests": ClipboardList,
  platforms: Megaphone,
  "product-types": Layers,
  advertising: Megaphone,
  reports: BarChart3,
  "meta-api": RefreshCw,
  whatsapp: MessageSquare,
  settings: Settings,
  roles: ShieldCheck,
  profile: User,
  notifications: Bell,
  notices: BellRing,
};

const ALL_NAV = [
  { label: "Overview", href: "/admin", key: "overview" },
  { label: "Ad Accounts Insights", href: "/admin/ad-accounts", key: "ad-accounts" },
  { label: "Ad Accounts TopUp", href: "/admin/ad-accounts-topup", key: "ad-accounts-topup" },
  { label: "Ad Account Request", href: "/admin/ad-account-requests", key: "ad-account-requests" },
  { label: "Platforms", href: "/admin/platforms", key: "platforms" },
  { label: "Product Types", href: "/admin/product-types", key: "product-types" },
  { label: "Deposit Verification", href: "/admin/deposits", key: "deposits" },
  { label: "Support Tickets", href: "/admin/support-tickets", key: "support-tickets" },
  { label: "Payment Methods", href: "/admin/payment-methods", key: "payment-methods" },
  { label: "Top-Up Insights", href: "/admin/top-up-insights", key: "top-up-insights" },
  { label: "Balance Logs", href: "/admin/balance-logs", key: "balance-logs" },
  { label: "User Management", href: "/admin/user-management", key: "user-management" },
  { label: "Roles & Permissions", href: "/admin/roles", key: "roles" },
  { label: "Notices", href: "/admin/notices", key: "notices" },
  // { label: "Reports", href: "/admin/reports", key: "reports" },
];

const SETTINGS_CHILDREN = [
  { label: "General", href: "/admin/settings", key: "settings" },
  { label: "Meta API", href: "/admin/meta-api", key: "meta-api" },
  { label: "WhatsApp", href: "/admin/whatsapp", key: "whatsapp" },
];

const ADVERTISING_CHILDREN = [
  { label: "Overview", href: "/admin/advertising/overview" },
  // { label: "Ad Accounts", href: "/admin/advertising/accounts" },
  { label: "Campaigns", href: "/admin/advertising/campaigns" },
  { label: "Performance", href: "/admin/advertising/performance" },
  // { label: "Meta Integration", href: "/admin/advertising/integration" },
  // { label: "Account Assignments", href: "/admin/advertising/assignments" },
  // { label: "Sync Logs", href: "/admin/advertising/sync-logs" },
  { label: "Settings", href: "/admin/advertising/settings" },
];

export default function DashboardSidebar({ open, onClose, isOverview = false }) {
  const pathname = usePathname();
  const settings = useSettings();
  const { profile, access } = useAdmin();
  const { user } = useAuth();
  const prefetchAdvertising = useAdvertisingPrefetch();
  const { unread } = useTicketAlerts();
  const { pending: pendingDeposits } = useDepositAlerts();
  const { unread: notifUnread, requestUnread } = useNotifications();
  const [chatUnread, setChatUnread] = React.useState(0);
  const [internalUnread, setInternalUnread] = React.useState(0);
  React.useEffect(() => {
    if (!profile?.uid) return;
    const load = () => fetch(`/api/admin/chat/unread?uid=${encodeURIComponent(profile.uid)}`).then(r=>r.json()).then(d=>{ if(d.success) setChatUnread(d.unread||0); }).catch(()=>{});
    const loadInternal = async () => {
      try {
        const res = await authFetch("/api/internal-chat/unread", {}, user);
        const data = await res.json();
        if (data.success) setInternalUnread(data.unread || 0);
      } catch {}
    };
    load();
    loadInternal();
  }, [profile?.uid, user]);
  useSSE({
    uid: profile?.uid,
    channels: [],
    onEvent: (type) => {
      if (type === "internal:message" || type === "internal:read" || type === "internal:call") {
        authFetch("/api/internal-chat/unread", {}, user)
          .then((r) => r.json())
          .then((d) => { if (d.success) setInternalUnread(d.unread || 0); })
          .catch(() => {});
        return;
      }
      if (type !== "chat:message" && type !== "chat:read") return;
      fetch(`/api/admin/chat/unread?uid=${encodeURIComponent(profile.uid)}`).then((r) => r.json()).then((d) => { if (d.success) setChatUnread(d.unread || 0); }).catch(() => {});
    },
    onReconnect: () => {
      fetch(`/api/admin/chat/unread?uid=${encodeURIComponent(profile.uid)}`)
        .then((r) => r.json()).then((d) => { if (d.success) setChatUnread(d.unread || 0); }).catch(() => {});
      authFetch("/api/internal-chat/unread", {}, user)
        .then((r) => r.json()).then((d) => { if (d.success) setInternalUnread(d.unread || 0); }).catch(() => {});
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
  const role = profile?.role || "customer";

  const allowed = getAllowedRoutes(role, access?.permissions);
  const navItems = ALL_NAV.filter((item) =>
    item.key === "overview" ? true : allowed.includes(item.key)
  );
  const roleLabel = role.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());

  // Requested sidebar order. Any existing item NOT listed here is kept and
  // rendered below the listed items, preserving its relative order.
  const NAV_ORDER = [
    "overview",
    "ad-accounts",
    "ad-accounts-topup",
    "ad-account-requests",
    "platforms",
    "product-types",
    "advertising",
    "deposits",
    "support-tickets",
    "payment-methods",
    "top-up-insights",
    "balance-logs",
    "user-management",
    "roles",
    "notices",
    "settings",
  ];
  const orderIndex = (key) => {
    const i = NAV_ORDER.indexOf(key);
    return i === -1 ? NAV_ORDER.length : i;
  };
  const orderedTopItems = navItems
    .filter((item) => NAV_ORDER.includes(item.key))
    .sort((a, b) => orderIndex(a.key) - orderIndex(b.key));
  const extraItems = navItems.filter((item) => !NAV_ORDER.includes(item.key));

  const renderNavItem = (item) => {
    const active = pathname === item.href;
    const Icon = ICON_MAP[item.key] || LayoutGrid;
    return (
      <Link key={item.href} href={item.href}
        className={`group flex items-center gap-3 ${isOverview ? "rounded-xl px-3.5 py-2.5" : "rounded-2xl px-4 py-3"} text-sm font-medium transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${active
          ? "text-white shadow-lg"
          : "text-white/70 hover:bg-white/8 hover:text-white"
          }`}
        style={active ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}
        onClick={() => { if (window.innerWidth < 1024) onClose(); }}>
        <span className={`flex ${isOverview ? "h-8 w-8" : "h-9 w-9"} shrink-0 items-center justify-center rounded-xl transition-colors ${active ? "bg-white/20 text-white" : "bg-white/10 group-hover:bg-white/15"}`}>
          <Icon size={isOverview ? 17 : 18} />
        </span>
        <span className="truncate">{item.label}</span>
        {badgeFor(item.key) > 0 && (
          <span className="ml-auto flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white tabular-nums">
            {badgeFor(item.key) > 99 ? "99+" : badgeFor(item.key)}
          </span>
        )}
      </Link>
    );
  };

  const showAdvertising = allowed.includes("advertising");
  const advertisingActive = pathname.startsWith("/admin/advertising");
  const [advertisingOpen, setAdvertisingOpen] = React.useState(false);
  const advertisingExpanded = advertisingOpen || advertisingActive;

  const settingsChildren = SETTINGS_CHILDREN.filter((item) => allowed.includes(item.key));
  const settingsActive = settingsChildren.some((item) => pathname === item.href || pathname.startsWith(item.href + "/"));
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const settingsExpanded = settingsOpen || settingsActive;

  const HELP_CENTER_CHILDREN = [
    { label: "All Articles", href: "/admin/help-center", key: "help-center" },
    { label: "Create Article", href: "/admin/help-center/new", key: "help-center" },
    { label: "Categories", href: "/admin/help-center/categories", key: "help-center" },
    { label: "Feedback", href: "/admin/help-center/feedback", key: "help-center" },
  ];
  const helpCenterActive = pathname.startsWith("/admin/help-center");
  const [helpCenterOpen, setHelpCenterOpen] = React.useState(false);
  const helpCenterExpanded = helpCenterOpen || helpCenterActive;
  const showHelpCenter = profile?.role === "admin";

  return (
    <>
      <div
        className={`fixed inset-0 z-30 bg-slate-950/50 transition-opacity duration-200 lg:hidden ${open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`}
        onClick={onClose}
      />
      <aside
        className={`fixed left-0 top-0 z-40 flex h-full w-72 flex-col border-r border-white/10 bg-gradient-to-b from-[#101828] via-[#0F172A] to-[#111827] text-white shadow-2xl transition-transform duration-300 lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className={`flex items-center justify-between border-b border-white/10 ${isOverview ? "px-5 py-4" : "px-6 py-5"}`}>
          <Link href="/admin" className="flex items-center gap-3 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt="Adsbuzz" className="h-8 w-auto" />
          </Link>
          <button onClick={onClose} className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white lg:hidden" aria-label="Close sidebar"><X size={18} /></button>
        </div>

        <div className={isOverview ? "px-4 pt-4 pb-3" : "px-6 py-5"}>
          {/* Level Switcher */}
          <div className={isOverview ? "" : "px-3 pt-3"}>
            <div className={`flex items-center gap-1 p-1 rounded-xl ${isOverview ? "bg-slate-800/90 border border-white/10 shadow-inner" : "bg-slate-800 border border-slate-700"}`}>
              {/* Level 1 */}
              <button
                className={`flex-1 py-2 rounded-lg text-xs font-bold text-white shadow-md cursor-default ${isOverview ? "" : "bg-orange-500"}`}
                style={isOverview ? { backgroundColor: secondary, boxShadow: `0 2px 10px ${secondary}40` } : undefined}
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
                className="flex-1 py-2 rounded-lg text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-700 transition-all duration-200 cursor-pointer"
                title="Go to Level 2"
              >
                ERP
              </button>
            </div>
          </div>
        </div>

        <nav className={`flex-1 overflow-y-auto px-4 pb-6 ${isOverview ? "[scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.16)_transparent]" : ""}`}>
          <p className={`px-2 ${isOverview ? "pb-2.5 text-[11px] tracking-[0.22em] text-white/45" : "pb-3 text-xs tracking-[0.3em] text-white/40"} font-semibold uppercase`}>Navigation</p>
          <div className="space-y-1">
            {orderedTopItems.map((item) => renderNavItem(item))}
            {showAdvertising && (
              <div>
                <button
                  onClick={() => setAdvertisingOpen((v) => !v)}
                  aria-expanded={advertisingExpanded}
                  className={`group flex w-full items-center gap-3 ${isOverview ? "rounded-xl px-3.5 py-2.5" : "rounded-2xl px-4 py-3"} text-sm font-medium transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${advertisingActive
                    ? "text-white shadow-lg"
                    : "text-white/70 hover:bg-white/8 hover:text-white"
                    }`}
                  style={advertisingActive ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}>
                  <span className={`flex ${isOverview ? "h-8 w-8" : "h-9 w-9"} shrink-0 items-center justify-center rounded-xl transition-colors ${advertisingActive ? "bg-white/20" : "bg-white/10 group-hover:bg-white/15"}`}>
                    <Megaphone size={isOverview ? 17 : 18} />
                  </span>
                  <span className="flex-1 text-left">Advertising</span>
                  <ChevronDown size={16} className={`transition-transform duration-200 ${advertisingExpanded ? "rotate-0" : "-rotate-90"}`} />
                </button>
                <div className={`grid transition-all duration-200 ease-in-out ${advertisingExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                  <div className="overflow-hidden">
                    <div className="ml-4 mt-1 space-y-1 border-l-2 border-white/10 pl-6">
                      {ADVERTISING_CHILDREN.map((child) => {
                        const childActive = pathname === child.href || pathname.startsWith(child.href + "/");
                        const prefetchUrl = child.label === "Overview"
                          ? "/api/admin/advertising/overview?range=last_30d&section=summary"
                          : "/api/admin/advertising/accounts?limit=500";
                        return (
                          <Link key={child.href} href={child.href}
                            className={`group flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${childActive
                              ? "text-white shadow-lg"
                              : "text-white/60 hover:bg-white/8 hover:text-white"
                              }`}
                            style={childActive ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}
                            onMouseEnter={() => prefetchAdvertising(prefetchUrl)}
                            onClick={() => { if (window.innerWidth < 1024) onClose(); }}>
                            <span className={`h-1.5 w-1.5 rounded-full ${childActive ? "bg-white" : "bg-white/40"}`} style={childActive ? { backgroundColor: "#fff" } : {}} />
                            <span>{child.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {settingsChildren.length > 0 && (
              <div>
                <button
                  onClick={() => setSettingsOpen((v) => !v)}
                  aria-expanded={settingsExpanded}
                  className={`group flex w-full items-center gap-3 ${isOverview ? "rounded-xl px-3.5 py-2.5" : "rounded-2xl px-4 py-3"} text-sm font-medium transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${settingsActive
                    ? "text-white shadow-lg"
                    : "text-white/70 hover:bg-white/8 hover:text-white"
                    }`}
                  style={settingsActive ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}>
                  <span className={`flex ${isOverview ? "h-8 w-8" : "h-9 w-9"} shrink-0 items-center justify-center rounded-xl transition-colors ${settingsActive ? "bg-white/20" : "bg-white/10 group-hover:bg-white/15"}`}>
                    <Settings size={isOverview ? 17 : 18} />
                  </span>
                  <span className="flex-1 text-left">Settings</span>
                  <ChevronDown size={16} className={`transition-transform duration-200 ${settingsExpanded ? "rotate-0" : "-rotate-90"}`} />
                </button>
                <div className={`grid transition-all duration-200 ease-in-out ${settingsExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                  <div className="overflow-hidden">
                    <div className="ml-4 mt-1 space-y-1 border-l-2 border-white/10 pl-6">
                      {settingsChildren.map((child) => {
                        const childActive = pathname === child.href || pathname.startsWith(child.href + "/");
                        const ChildIcon = ICON_MAP[child.key] || LayoutGrid;
                        return (
                          <Link key={child.href} href={child.href}
                            className={`group flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${childActive
                              ? "text-white shadow-lg"
                              : "text-white/60 hover:bg-white/8 hover:text-white"
                              }`}
                            style={childActive ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}
                            onClick={() => { if (window.innerWidth < 1024) onClose(); }}>
                            <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${childActive ? "bg-white/20" : "bg-white/10 group-hover:bg-white/15"}`}>
                              <ChildIcon size={16} />
                            </span>
                            <span>{child.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {extraItems.map((item) => renderNavItem(item))}
            {showHelpCenter && (
              <div>
                <button
                  onClick={() => setHelpCenterOpen((v) => !v)}
                  aria-expanded={helpCenterExpanded}
                  className={`group flex w-full items-center gap-3 ${isOverview ? "rounded-xl px-3.5 py-2.5" : "rounded-2xl px-4 py-3"} text-sm font-medium transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 ${helpCenterActive
                    ? "text-white shadow-lg"
                    : "text-white/70 hover:bg-white/8 hover:text-white"
                    }`}
                  style={helpCenterActive ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}>
                  <span className={`flex ${isOverview ? "h-8 w-8" : "h-9 w-9"} shrink-0 items-center justify-center rounded-xl transition-colors ${helpCenterActive ? "bg-white/20" : "bg-white/10 group-hover:bg-white/15"}`}>
                    <CircleHelp size={isOverview ? 17 : 18} />
                  </span>
                  <span className="flex-1 text-left">Help Center</span>
                  <ChevronDown size={16} className={`transition-transform duration-200 ${helpCenterExpanded ? "rotate-0" : "-rotate-90"}`} />
                </button>
                <div className={`grid transition-all duration-200 ease-in-out ${helpCenterExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                  <div className="overflow-hidden">
                    <div className="ml-4 mt-1 space-y-1 border-l-2 border-white/10 pl-6">
                      {HELP_CENTER_CHILDREN.map((child) => {
                        const childActive = pathname === child.href || pathname.startsWith(child.href + "/");
                        return (
                          <Link key={child.href + child.label} href={child.href}
                            className={`group flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${childActive
                              ? "text-white shadow-lg"
                              : "text-white/60 hover:bg-white/8 hover:text-white"
                              }`}
                            style={childActive ? { backgroundColor: secondary, boxShadow: `0 4px 14px ${secondary}33` } : {}}
                            onClick={() => { if (window.innerWidth < 1024) onClose(); }}>
                            <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${childActive ? "bg-white/20" : "bg-white/10 group-hover:bg-white/15"}`}>
                              <CircleHelp size={16} />
                            </span>
                            <span>{child.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {renderNavItem({ label: "Live Chat", href: "/admin/chat", key: "chat" })}
            {renderNavItem({ label: "Internal Chat", href: "/admin/internal-chat", key: "internal-chat" })}
            {renderNavItem({ label: "Notifications", href: "/admin/notifications", key: "notifications" })}
            {renderNavItem({ label: "Profile", href: "/admin/profile", key: "profile" })}
          </div>
        </nav>
      </aside>
    </>
  );
}
