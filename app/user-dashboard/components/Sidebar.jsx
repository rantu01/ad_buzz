"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { Home, ListChecks, User, CreditCard, X, AppWindowMac, DollarSign, ChevronDown, LifeBuoy, Bell, BellRing, CircleHelp, MessageCircle, FilePlus2, Megaphone } from "lucide-react";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { useUserAlerts } from "./UserAlertProvider";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import useSSE from "@/app/Component/Hooks/useSSE";
import { useNotices } from "@/app/Component/Notices/NoticeProvider";
import { useAdvertisingPrefetch } from "@/app/Component/Advertising/useAdvertising";

// Sidebar order (ascending): Dashboard, Ad Account Topup, Ad Account Request,
// Advertising, Deposits, Balance Log, Live Chat, Support, Notices,
// Notifications, Profile. Advertising/Deposits/Balance Log and Support are
// expandable groups rendered inline in the JSX below.
const navTop = [
    { label: "Dashboard", href: "/user-dashboard", icon: AppWindowMac },
    { label: "Ad Account Topup", href: "/user-dashboard/ad-account", icon: ListChecks },
    { label: "Ad Account Request", href: "/user-dashboard/ad-account-request", icon: FilePlus2 },
    // { label: "Need Help?", href: "https://wa.me/message/JPEP3WIO5LALA1", icon: LifeBuoy },
];

const navLiveChat = [
    { label: "Live Chat", href: "/user-dashboard/chat", icon: MessageCircle, badgeKey: "chat" },
];

const supportChildren = [
    { label: "Tickets", href: "/user-dashboard/support-tickets", icon: LifeBuoy, badgeKey: "tickets" },
    { label: "Help Center", href: "/help-center", icon: CircleHelp, matchPrefix: true },
];

const navBottom = [
    { label: "Notices", href: "/user-dashboard/notices", icon: BellRing, badgeKey: "notices" },
    { label: "Notifications", href: "/user-dashboard/notifications", icon: Bell, badgeKey: "notifs" },
    { label: "Profile", href: "/user-dashboard/profile", icon: User },
];

const paymentChildren = [
    { label: "Add Funds", href: "/user-dashboard/deposits" },
    { label: "Deposits History", href: "/user-dashboard/Payment-History" },
];

const balanceChildren = [
    { label: "Balance Overview", href: "/user-dashboard/balance" },
    { label: "Balance History", href: "/user-dashboard/balance-history" },
];

const advertisingChildren = [
    { label: "Overview", href: "/user-dashboard/advertising/overview" },
    { label: "Campaigns", href: "/user-dashboard/advertising/campaigns" },
    { label: "Performance", href: "/user-dashboard/advertising/performance" },
];

export default function UserSidebar({ open, onClose }) {
    const pathname = usePathname();
    const settings = useSettings();
    const logo = settings?.logo || "/logo.jpeg";
    const primary = "#101829" || "#101829";
    const secondary = settings?.secondaryColor || "#F48E2B";
    const activeBlue = "#F48E2B";
    const { unread, ticketUnread } = useUserAlerts();
    const { counts: noticeCounts } = useNotices();
    const { user } = useAuth();
    const prefetchAdvertising = useAdvertisingPrefetch();
    const [chatUnread, setChatUnread] = useState(0);
    useEffect(() => {
        if (!user?.uid) return;
        const load = () => fetch(`/api/user/chat/unread?uid=${encodeURIComponent(user.uid)}`).then(r=>r.json()).then(d=>{ if(d.success) setChatUnread(d.unread||0); }).catch(()=>{});
        load();
    }, [user?.uid]);
    useSSE({
        uid: user?.uid,
        channels: [],
        onEvent: (type) => {
            if (type !== "chat:message" && type !== "chat:read") return;
            fetch(`/api/user/chat/unread?uid=${encodeURIComponent(user.uid)}`).then((r) => r.json()).then((d) => { if (d.success) setChatUnread(d.unread || 0); }).catch(() => {});
        },
    });
    const badgeFor = (key) => {
        if (key === "notices") return noticeCounts.unread || 0;
        if (key === "notifs") return unread;
        if (key === "tickets") return ticketUnread;
        if (key === "chat") return chatUnread;
        return 0;
    };

    const [paymentsOpen, setPaymentsOpen] = useState(
        pathname.startsWith("/user-dashboard/deposits") || pathname.startsWith("/user-dashboard/Payment-History")
    );
    const [balanceOpen, setBalanceOpen] = useState(
        pathname.startsWith("/user-dashboard/balance")
    );
    const [advertisingOpen, setAdvertisingOpen] = useState(
        pathname.startsWith("/user-dashboard/advertising")
    );
    const [supportOpen, setSupportOpen] = useState(
        pathname.startsWith("/user-dashboard/support-tickets") || pathname.startsWith("/help-center")
    );

    const onCloseRef = useRef(onClose);
    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    const handleNavClick = () => {
        if (window.innerWidth < 1024) onCloseRef.current?.();
    };

    // Prevent background page scroll bleed while the mobile sidebar drawer is open.
    useEffect(() => {
        if (!open) return;
        const previousOverflow = document.body.style.overflow;
        const syncScrollLock = () => {
            if (window.innerWidth < 1024) {
                document.body.style.overflow = "hidden";
            } else {
                document.body.style.overflow = previousOverflow;
            }
        };
        const onKeyDown = (event) => {
            if (event.key === "Escape" && window.innerWidth < 1024) onCloseRef.current?.();
        };
        syncScrollLock();
        window.addEventListener("resize", syncScrollLock);
        window.addEventListener("keydown", onKeyDown);
        return () => {
            window.removeEventListener("resize", syncScrollLock);
            window.removeEventListener("keydown", onKeyDown);
            document.body.style.overflow = previousOverflow;
        };
    }, [open]);

    const paymentsActive = pathname.startsWith("/user-dashboard/deposits") || pathname.startsWith("/user-dashboard/Payment-History");
    const balanceActive = pathname.startsWith("/user-dashboard/balance");
    const advertisingActive = pathname.startsWith("/user-dashboard/advertising");
    const supportActive = pathname.startsWith("/user-dashboard/support-tickets") || pathname.startsWith("/help-center");

    const activeBg = { backgroundColor: activeBlue };

    // Shared renderer for the single (non-expandable) sidebar links so every
    // item keeps the same active state and unread badge behavior after the
    // menu was reordered.
    const renderNavLink = (item) => {
        const active = item.matchPrefix
            ? (pathname === item.href || pathname.startsWith(item.href + "/"))
            : pathname === item.href;
        const Icon = item.icon;
        const badge = badgeFor(item.badgeKey);
        return (
            <Link key={item.href} href={item.href}
                className={`group flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${active ? "text-white shadow" : "text-white/70 hover:bg-white/10"}`}
                style={active ? activeBg : {}}
                onClick={handleNavClick}>
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${active ? "bg-white/10" : "bg-white/5"}`}><Icon size={18} /></span>
                <span>{item.label}</span>
                {badge > 0 && (
                    <span className="ml-auto flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">
                        {badge > 99 ? "99+" : badge}
                    </span>
                )}
            </Link>
        );
    };

    return (
        <>
            <div
                className={`fixed inset-0 z-30 bg-slate-950/50 transition-opacity duration-200 lg:hidden ${open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"}`}
                onClick={onClose}
            />

            <aside
                className={`user-sidebar-aside fixed inset-y-0 left-0 z-40 flex w-64 flex-col overflow-hidden transition-transform duration-300 lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
                style={{ backgroundColor: primary }}
            >
                <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-6 py-5">
                    <Link href="/">
                        <div className="flex items-center gap-3">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={logo} alt="Adsbuzz" className="h-8 w-auto" />
                            {/* <div>
                                <p className="text-xs uppercase tracking-[0.35em]" style={{ color: secondary }}>{settings?.siteName || "Adsbuzz"}</p>
                                <h2 className="mt-1 text-lg font-semibold">Your Dashboard</h2>
                            </div> */}
                        </div>
                    </Link>
                    <button onClick={onClose} className="rounded-full p-2 text-white/70 hover:bg-white/10 lg:hidden" aria-label="Close sidebar"><X size={18} /></button>
                </div>

                <nav aria-label="User dashboard navigation" className="user-sidebar-nav min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y px-4 py-6">
                    <div className="space-y-1">
                        {navTop.map(renderNavLink)}

                        <div>
                            <button onClick={() => setAdvertisingOpen(!advertisingOpen)}
                                    aria-expanded={advertisingOpen || advertisingActive}
                                    className={`group flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${advertisingActive ? "text-white shadow" : "text-white/70 hover:bg-white/10"}`}
                                    style={advertisingActive ? activeBg : {}}>
                                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${advertisingActive ? "bg-white/10" : "bg-white/5"}`}><Megaphone size={18} /></span>
                                <span className="flex-1 text-left">Advertising</span>
                                <ChevronDown size={16} className={`transition-transform duration-200 ${advertisingOpen || advertisingActive ? "rotate-0" : "-rotate-90"}`} />
                            </button>
                            <div className={`grid transition-all duration-200 ease-in-out ${advertisingOpen || advertisingActive ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                                <div className="min-h-0 overflow-hidden">
                                    <div className="ml-4 mt-1 space-y-1 pl-6 border-l-2 border-white/10">
                                        {advertisingChildren.map((child) => {
                                            const childActive = pathname === child.href;
                                            const prefetchUrl = child.label === "Overview"
                                                ? "/api/advertising/overview?range=last_30d&section=summary"
                                                : "/api/advertising/accounts";
                                            return (<Link key={child.href} href={child.href} onClick={handleNavClick}
                                                className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${childActive ? "text-white" : "text-white/60 hover:bg-white/10 hover:text-white"}`}
                                                style={childActive ? { backgroundColor: activeBlue } : {}}
                                                onMouseEnter={() => prefetchAdvertising(prefetchUrl)}>
                                                <span className={`h-1.5 w-1.5 rounded-full ${childActive ? "bg-white" : "bg-white/40"}`} style={childActive ? { backgroundColor: activeBlue } : {}} />{child.label}</Link>);
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div>
                            <button onClick={() => setPaymentsOpen(!paymentsOpen)}
                                    className={`group flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${paymentsActive ? "text-white shadow" : "text-white/70 hover:bg-white/10"}`}
                                style={paymentsActive ? activeBg : {}}>
                                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${paymentsActive ? "bg-white/10" : "bg-white/5"}`}><DollarSign size={18} /></span>
                                <span className="flex-1 text-left">Deposits</span>
                                <ChevronDown size={16} className={`transition-transform duration-200 ${paymentsOpen ? "rotate-0" : "-rotate-90"}`} />
                            </button>
                            <div className={`grid transition-all duration-200 ease-in-out ${paymentsOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                                <div className="min-h-0 overflow-hidden">
                                    <div className="ml-4 mt-1 space-y-1 pl-6 border-l-2 border-white/10">
                                        {paymentChildren.map((child) => {
                                            const childActive = pathname === child.href;
                                            return (<Link key={child.href} href={child.href} onClick={handleNavClick}
                                                className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${childActive ? "text-white" : "text-white/60 hover:bg-white/10 hover:text-white"}`}
                                                style={childActive ? { backgroundColor: activeBlue } : {}}>
                                                <span className={`h-1.5 w-1.5 rounded-full ${childActive ? "bg-white" : "bg-white/40"}`} style={childActive ? { backgroundColor: activeBlue } : {}} />{child.label}</Link>);
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div>
                            <button onClick={() => setBalanceOpen(!balanceOpen)}
                                    className={`group flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${balanceActive ? "text-white shadow" : "text-white/70 hover:bg-white/10"}`}
                                style={balanceActive ? activeBg : {}}>
                                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${balanceActive ? "bg-white/10" : "bg-white/5"}`}><CreditCard size={18} /></span>
                                <span className="flex-1 text-left">Balance Log</span>
                                <ChevronDown size={16} className={`transition-transform duration-200 ${balanceOpen ? "rotate-0" : "-rotate-90"}`} />
                            </button>
                            <div className={`grid transition-all duration-200 ease-in-out ${balanceOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                                <div className="min-h-0 overflow-hidden">
                                    <div className="ml-4 mt-1 space-y-1 pl-6 border-l-2 border-white/10">
                                        {balanceChildren.map((child) => {
                                            const childActive = pathname === child.href;
                                            return (<Link key={child.href} href={child.href} onClick={handleNavClick}
                                                className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${childActive ? "text-white" : "text-white/60 hover:bg-white/10 hover:text-white"}`}
                                                style={childActive ? { backgroundColor: activeBlue } : {}}>
                                                <span className={`h-1.5 w-1.5 rounded-full ${childActive ? "bg-white" : "bg-white/40"}`} style={childActive ? { backgroundColor: activeBlue } : {}} />{child.label}</Link>);
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {navLiveChat.map(renderNavLink)}

                        <div>
                            <button onClick={() => setSupportOpen(!supportOpen)}
                                    aria-expanded={supportOpen || supportActive}
                                    className={`group flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors ${supportActive ? "text-white shadow" : "text-white/70 hover:bg-white/10"}`}
                                    style={supportActive ? activeBg : {}}>
                                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${supportActive ? "bg-white/10" : "bg-white/5"}`}><LifeBuoy size={18} /></span>
                                <span className="flex-1 text-left">Support</span>
                                <ChevronDown size={16} className={`transition-transform duration-200 ${supportOpen || supportActive ? "rotate-0" : "-rotate-90"}`} />
                            </button>
                            <div className={`grid transition-all duration-200 ease-in-out ${supportOpen || supportActive ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                                <div className="min-h-0 overflow-hidden">
                                    <div className="ml-4 mt-1 space-y-1 pl-6 border-l-2 border-white/10">
                                        {supportChildren.map((child) => {
                                            const childActive = child.matchPrefix
                                                ? (pathname === child.href || pathname.startsWith(child.href + "/"))
                                                : pathname === child.href;
                                            const ChildIcon = child.icon;
                                            const badge = badgeFor(child.badgeKey);
                                            return (
                                                <Link key={child.href} href={child.href} onClick={handleNavClick}
                                                    className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${childActive ? "text-white" : "text-white/60 hover:bg-white/10 hover:text-white"}`}
                                                    style={childActive ? activeBg : {}}>
                                                    <span className={`h-1.5 w-1.5 rounded-full ${childActive ? "bg-white" : "bg-white/40"}`} style={childActive ? { backgroundColor: activeBlue } : {}} />
                                                    <ChildIcon size={15} />
                                                    <span className="flex-1">{child.label}</span>
                                                    {badge > 0 && (
                                                        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">
                                                            {badge > 99 ? "99+" : badge}
                                                        </span>
                                                    )}
                                                </Link>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {navBottom.map(renderNavLink)}
                    </div>
                </nav>

                
            </aside>
        </>
    );
}
