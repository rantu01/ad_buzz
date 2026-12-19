"use client";

import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { Bell, BellRing, CheckCircle2, MessageCircle, Receipt, ShieldCheck, Volume2, VolumeX } from "lucide-react";
import { useUserAlerts } from "../components/UserAlertProvider";
import { playNotificationChime } from "@/app/Component/Notifications/useNotificationSound";
import { getNotificationPreference, setNotificationPreference } from "@/lib/browserNotifications";

const NOTIFICATION_CATEGORIES = [
  { label: "Deposit", description: "Deposit submissions, approvals, and rejections.", icon: Receipt, tone: "bg-emerald-50 text-emerald-600" },
  { label: "Ticket Update", description: "Replies and status updates on your support tickets.", icon: ShieldCheck, tone: "bg-blue-50 text-blue-600" },
  { label: "Notice", description: "Important account and service announcements.", icon: BellRing, tone: "bg-amber-50 text-amber-600" },
  { label: "Live Chat", description: "New messages from the Adsbuzz support team.", icon: MessageCircle, tone: "bg-violet-50 text-violet-600" },
  { label: "Ad Account Request", description: "Status changes for your ad account requests.", icon: CheckCircle2, tone: "bg-orange-50 text-orange-600" },
];

function PermissionLabel(permission) {
  if (permission === "granted") return "Allowed";
  if (permission === "denied") return "Blocked in browser settings";
  if (permission === "default") return "Permission not requested yet";
  return "Not supported in this browser";
}

function SettingToggle({ checked, onChange, disabled = false, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? "border-[#EA580C] bg-[#EA580C]" : "border-slate-300 bg-slate-200"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}

export default function NotificationSettingsPage() {
  const { soundOn, toggleSound } = useUserAlerts();
  const [browserPref, setBrowserPref] = useState("unset");
  const [permission, setPermission] = useState("unsupported");

  useEffect(() => {
    // Read browser-only preferences after mount to avoid hydration mismatches.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBrowserPref(getNotificationPreference());
    setPermission(typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported");
  }, []);

  const browserEnabled = permission === "granted" && browserPref !== "off";

  async function handleToggleBrowser() {
    if (permission === "unsupported") return;
    if (permission === "denied") {
      Swal.fire({
        icon: "warning",
        title: "Browser notifications blocked",
        text: "Allow notifications for this site in your browser settings, then try again.",
      });
      return;
    }
    if (browserEnabled) {
      setNotificationPreference("off");
      setBrowserPref("off");
      return;
    }
    setNotificationPreference("on");
    setBrowserPref("on");
    if (permission === "default") {
      try {
        const result = await Notification.requestPermission();
        setPermission(result);
        if (result === "denied") {
          Swal.fire({
            icon: "warning",
            title: "Permission denied",
            text: "Desktop notifications will not be shown until you allow them in your browser settings.",
          });
        }
      } catch {
        setPermission("default");
      }
    }
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 sm:text-sm">My Account</p>
        <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl lg:text-3xl">Notifications Setting</h1>
        <p className="mt-1 text-xs text-slate-600 sm:text-sm">Choose how you want to be alerted when new activity arrives on your account.</p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
          <h2 className="text-base font-bold text-slate-900">Alert delivery</h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">These controls apply to notifications while you use the dashboard.</p>
        </div>

        <div className="divide-y divide-slate-100">
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex min-w-0 items-start gap-3">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${soundOn ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"}`}>
                {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Notification sound</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">Play a chime when a new notification arrives while the dashboard is open.</p>
                <p className={`mt-1 text-[11px] font-medium ${soundOn ? "text-emerald-600" : "text-slate-400"}`}>{soundOn ? "On" : "Off"}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-center">
              {soundOn && (
                <button
                  type="button"
                  onClick={() => playNotificationChime()}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-orange-300 hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-200"
                >
                  Test sound
                </button>
              )}
              <SettingToggle checked={soundOn} onChange={toggleSound} label="Toggle notification sound" />
            </div>
          </div>

          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex min-w-0 items-start gap-3">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${browserEnabled ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-500"}`}>
                <Bell size={18} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Desktop notifications</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">Show a browser notification when the dashboard tab is in the background.</p>
                <p className={`mt-1 text-[11px] font-medium ${permission === "denied" ? "text-red-600" : browserEnabled ? "text-emerald-600" : "text-slate-400"}`}>
                  {PermissionLabel(permission)}
                </p>
              </div>
            </div>
            <div className="self-end sm:self-center">
              <SettingToggle
                checked={browserEnabled}
                onChange={handleToggleBrowser}
                disabled={permission === "unsupported"}
                label="Toggle desktop notifications"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
          <h2 className="text-base font-bold text-slate-900">Notification types</h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">Only these five notification types appear in your notification center.</p>
        </div>
        <ul className="divide-y divide-slate-100">
          {NOTIFICATION_CATEGORIES.map((category) => {
            const Icon = category.icon;
            return (
              <li key={category.label} className="flex items-start gap-3 px-4 py-3.5 sm:px-6">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${category.tone}`}>
                  <Icon size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{category.label}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{category.description}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
