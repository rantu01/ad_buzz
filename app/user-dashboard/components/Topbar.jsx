"use client";

import { Menu, LifeBuoy } from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import NotificationBell from "@/app/Component/Notifications/NotificationBell";
import { useUserAlerts } from "./UserAlertProvider";
import { HighlightedName } from "@/app/Component/UserIdentity";

export default function UserTopbar({ onToggle }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const settings = useSettings();
  const [profile, setProfile] = useState(null);
  const { unread, items, markRead, markReadByRef, markAllRead, soundOn, toggleSound, refresh } = useUserAlerts();

  const handleLogout = async () => {
    await logout();
    router.replace("/");
    router.refresh();
  };

  useEffect(() => {
    let mounted = true;
    async function load() {
      if (!user?.uid) return setProfile(null);
      const res = await fetch(`/api/user/profile?uid=${encodeURIComponent(user.uid)}`);
      const data = await res.json();
      if (mounted && data?.success) setProfile(data.user);
    }
    load();
    // Refresh immediately when the picture is changed on the profile page.
    function onAvatarUpdated() { load(); }
    window.addEventListener("adbuzz:avatar-updated", onAvatarUpdated);
    return () => {
      mounted = false;
      window.removeEventListener("adbuzz:avatar-updated", onAvatarUpdated);
    };
  }, [user?.uid]);

  return (
    <header className="sticky top-0 z-20 border-b border-[#F1E7DF] bg-white/90 backdrop-blur">
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" onClick={onToggle}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#F1E7DF] bg-white text-slate-700 shadow-sm transition hover:border-secondary hover:text-primary-700 lg:hidden"
            aria-label="Toggle sidebar">
            <Menu size={18} />
          </button>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] truncate" style={{ color: settings?.secondaryColor || "#F48E2B" }}>Dashboard</p>
            <h1 className="truncate text-lg font-semibold text-slate-900 sm:text-xl">Welcome, Adsbuzz Self Service Portal</h1>
          </div>
        </div>
        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
            <NotificationBell
              unread={unread}
              items={items}
              title="Notifications"
              subtitle="Deposit, ticket update, notice, live chat, and ad account request updates"
              emptyText="No new notifications."
              viewAllLabel="View all notifications"
              customerOnly
              onOpen={refresh}
              onSelect={async (n) => {
                if (!n) return;
                // Ticket notifications always open the exact ticket, even
                // when it sits on another page/filter of the ticket list.
                if (n.refType === "ticket" && n.refId) {
                  markRead(String(n._id), { ticketDbId: String(n.refId) });
                  try {
                    if (typeof window !== "undefined") {
                      window.sessionStorage.setItem("ab_highlight_ticket", String(n.refId));
                    }
                  } catch { /* navigation still works */ }
                  router.push("/user-dashboard/support-tickets");
                  return;
                }
                // Ad account request updates open the exact referenced request.
                if (n.refType === "ad_account_request" && n.refId) {
                  await markReadByRef("ad_account_request", String(n.refId));
                  try {
                    if (typeof window !== "undefined") {
                      window.sessionStorage.setItem("ab_open_ad_request", String(n.refId));
                    }
                  } catch { /* navigation still works */ }
                  router.push(n.link || "/user-dashboard/ad-account-request");
                  return;
                }
                if (n.refType === "notice" && n.refId) {
                  markRead(String(n._id));
                  try {
                    if (typeof window !== "undefined") {
                      window.sessionStorage.setItem("ab_open_notice", String(n.refId));
                    }
                  } catch { /* navigation still works */ }
                  router.push(n.link || "/user-dashboard/notices");
                  return;
                }
                // Deposit + every other type opens its relevant page via
                // the stored link (deposits -> Payment-History).
                if (n.refType === "deposit") {
                  markRead(String(n._id));
                  router.push(n.link || "/user-dashboard/Payment-History");
                  return;
                }
                markRead(String(n._id));
                if (n.link) router.push(n.link);
              }}
              onViewAll={() => router.push("/user-dashboard/notifications")}
              onMarkAllRead={markAllRead}
              soundOn={soundOn}
              onToggleSound={toggleSound}
              accentClass="bg-amber-100 text-amber-700"
              icon={<LifeBuoy size={16} />}
            />
            <div className="flex items-center gap-2 rounded-2xl border border-[#F1E7DF] bg-white px-3 py-2 shadow-sm shrink-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full overflow-hidden text-sm font-bold text-white"
                style={profile?.avatar ? undefined : { background: `linear-gradient(135deg, ${settings?.primaryColor || "#135B9A"}, ${settings?.secondaryColor || "#F48E2B"})` }}>
                {profile?.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={profile.avatar} alt="Profile" className="h-full w-full object-cover" />
                ) : (
                  <span className="h-full w-full flex items-center justify-center">AB</span>
                )}
              </div>
              <div className="hidden sm:block min-w-0">
                <HighlightedName name={profile?.displayName || user?.email || 'Member'} className="text-sm leading-5 max-w-[180px]" />
                <div className="flex items-center gap-2 mt-0.5">
                  <p className="text-xs text-slate-500 whitespace-nowrap">Account</p>
                  <button onClick={handleLogout} className="text-xs text-red-600 underline whitespace-nowrap">Logout</button>
                </div>
              </div>
              <button onClick={handleLogout} className="sm:hidden text-xs text-red-600 underline font-medium whitespace-nowrap">Logout</button>
            </div>
        </div>
      </div>
    </header>
  );
}
