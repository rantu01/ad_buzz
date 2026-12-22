"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import Swal from "sweetalert2";
import { formatDate } from "@/lib/dateFormat";
import { useUserCurrency } from "../components/UserCurrencyProvider";
import { formatAmount, formatUsd, usdToUsdt } from "@/lib/currency";

function SkeletonProfile() {
  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <div className="animate-pulse">
        <div className="h-3 w-20 rounded bg-slate-200" />
        <div className="mt-2 h-7 w-48 max-w-full rounded bg-slate-200 sm:h-8" />
        <div className="mt-2 h-4 w-64 max-w-full rounded bg-slate-200" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
        <div className="lg:col-span-2">
          <div className="animate-pulse rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-6 h-5 w-44 rounded bg-slate-200" />
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <div className="mb-1 h-3 w-24 rounded bg-slate-200" />
                <div className="h-[46px] rounded-xl bg-slate-200" />
              </div>
              <div>
                <div className="mb-1 h-3 w-24 rounded bg-slate-200" />
                <div className="h-[46px] rounded-xl bg-slate-200" />
              </div>
            </div>
            <div className="mt-6">
              <div className="mb-1 h-3 w-12 rounded bg-slate-200" />
              <div className="h-[46px] rounded-xl bg-slate-200" />
            </div>
            <div className="mt-8 flex justify-end">
              <div className="h-11 w-36 rounded-xl bg-slate-200" />
            </div>
          </div>
        </div>
        <div>
          <div className="animate-pulse rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 h-4 w-28 rounded bg-slate-200" />
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex justify-between">
                  <div className="h-3 w-16 rounded bg-slate-200" />
                  <div className="h-3 w-20 rounded bg-slate-200" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { user, loading: authLoading } = useAuth();
  const settings = useSettings();
  const {
    dashboard,
    isLoading: currencyLoading,
    isGlobal,
    usdtRate,
    conversionLabel,
    customerTypeMeta,
    accountCurrency,
  } = useUserCurrency();
  const fileInputRef = useRef(null);
  const [profile, setProfile] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!user?.uid) { setIsLoading(false); return; }
    try {
      setError("");
      const res = await fetch(`/api/user/profile?uid=${encodeURIComponent(user.uid)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to load profile.");
      setProfile(data.user);
      setDisplayName(data.user.displayName || "");
      setPhoneNumber(data.user.phoneNumber || "");
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [user?.uid]);

  useEffect(() => { loadProfile(); }, [loadProfile]);

  async function handleUpdate(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(`/api/user/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: user.uid, displayName, phoneNumber }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to update profile.");
      Swal.fire("Updated!", "Your profile has been updated.", "success");
      loadProfile();
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function saveAvatar(avatar, successMessage) {
    setAvatarSaving(true);
    try {
      const res = await fetch(`/api/user/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: user.uid, avatar }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to update profile picture.");
      setProfile(data.user);
      // Keep the avatar in sync everywhere it is rendered (e.g. the topbar).
      window.dispatchEvent(new CustomEvent("adbuzz:avatar-updated", { detail: { avatar: data.user?.avatar || null } }));
      Swal.fire("Updated!", successMessage, "success");
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setAvatarSaving(false);
    }
  }

  function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow selecting the same file again
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) {
      Swal.fire("Invalid file", "Please choose a PNG, JPG, WEBP or GIF image.", "warning");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      Swal.fire("Too large", "Profile picture must be smaller than 2 MB.", "warning");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => saveAvatar(String(reader.result), "Your profile picture has been updated.");
    reader.onerror = () => Swal.fire("Error", "Could not read the selected image.", "error");
    reader.readAsDataURL(file);
  }

  function handleRemoveAvatar() {
    Swal.fire({
      title: "Remove profile picture?",
      text: "Your account will go back to showing your initials.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Remove",
      cancelButtonText: "Cancel",
    }).then((result) => {
      if (result.isConfirmed) saveAvatar(null, "Your profile picture has been removed.");
    });
  }

  if (authLoading) return <div className="py-10 text-slate-600 font-medium">Loading profile...</div>;

  if (isLoading || (currencyLoading && !dashboard)) return <SkeletonProfile />;

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 sm:text-sm">My Account</p>
        <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl lg:text-3xl">My Profile</h1>
        <p className="mt-1 text-xs text-slate-600 sm:text-sm">Manage your personal information and account details.</p>
      </div>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</div>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
        <div className="lg:col-span-2">
          <form onSubmit={handleUpdate} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="mb-6 text-lg font-bold text-slate-900">Personal Information</h2>

            <div className="mb-6 flex items-center gap-4 border-b border-slate-100 pb-6">
              {profile?.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profile.avatar} alt="Profile picture" className="h-16 w-16 rounded-full object-cover border border-slate-200" />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full overflow-hidden text-xl font-bold text-white"
                  style={{ background: `linear-gradient(135deg, ${settings?.primaryColor || "#135B9A"}, ${settings?.secondaryColor || "#F48E2B"})` }}>
                  AB
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Profile picture</p>
                <p className="mt-0.5 text-xs text-slate-500">PNG, JPG, WEBP or GIF. Max 2 MB.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => fileInputRef.current?.click()} disabled={avatarSaving}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:border-orange-400 hover:text-orange-600 transition disabled:opacity-50">
                    {avatarSaving ? "Uploading..." : profile?.avatar ? "Change picture" : "Upload picture"}
                  </button>
                  {profile?.avatar && (
                    <button type="button" onClick={handleRemoveAvatar} disabled={avatarSaving}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 transition disabled:opacity-50">
                      Remove
                    </button>
                  )}
                </div>
                <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleAvatarChange} className="hidden" aria-label="Upload profile picture" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-display-name" className="mb-1 block text-sm font-medium text-slate-700">Display Name</label>
                <input id="profile-display-name" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Your name"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500" />
              </div>
              <div>
                <label htmlFor="profile-phone-number" className="mb-1 block text-sm font-medium text-slate-700">Phone Number</label>
                <input id="profile-phone-number" type="text" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} placeholder="+1234567890"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500" />
              </div>
            </div>
            <div className="mt-6">
              <label htmlFor="profile-email" className="mb-1 block text-sm font-medium text-slate-700">Email</label>
              <input id="profile-email" type="email" value={profile?.email || user?.email || ""} disabled
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500 cursor-not-allowed" />
              <p className="mt-1 text-xs text-slate-400">Email cannot be changed.</p>
            </div>
            {profile?.role && (
              <div className="mt-4">
                <label htmlFor="profile-role" className="mb-1 block text-sm font-medium text-slate-700">Role</label>
                <input id="profile-role" type="text" value={profile.role} disabled
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500 cursor-not-allowed capitalize" />
              </div>
            )}
            {profile?.status && (
              <div className="mt-4">
                <span className="mb-1 block text-sm font-medium text-slate-700">Account Status</span>
                <span className={`inline-flex items-center rounded-lg px-3 py-1.5 text-sm font-medium capitalize ${profile.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{profile.status}</span>
              </div>
            )}
            <div className="mt-8 flex justify-end">
              <button type="submit" disabled={submitting}
                className="rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-8 py-3 text-sm font-semibold text-white shadow-md hover:from-orange-700 hover:to-rose-700 transition disabled:opacity-50">
                {submitting ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>

        <div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <h3 className="mb-4 text-sm font-bold text-slate-900">Account Details</h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Client Plan</span>
                <span className="text-right font-medium text-slate-700">{customerTypeMeta.plan}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Customer Type</span>
                <span className="font-medium text-slate-700">{customerTypeMeta.label}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Account Currency</span>
                <span className="font-medium text-slate-700">
                  {accountCurrency}
                  {isGlobal ? <span className="block text-[11px] font-normal text-slate-400">{conversionLabel}</span> : null}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Joined</span>
                <span className="font-medium text-slate-700">{profile?.createdAt ? formatDate(profile.createdAt) : "N/A"}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Last Login</span>
                <span className="font-medium text-slate-700">{profile?.lastLoginAt ? formatDate(profile.lastLoginAt) : "N/A"}</span>
              </div>
              {profile?.availableBalance !== undefined && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Balance</span>
                  {isGlobal ? (
                    <span className="text-right font-medium text-emerald-700">
                      {formatAmount(usdToUsdt(profile.availableBalance, usdtRate))} USDT
                      <span className="block text-[11px] font-normal text-slate-400">
                        ≈ {formatUsd(profile.availableBalance)} USD
                      </span>
                    </span>
                  ) : (
                    <span className="font-medium text-emerald-700">${Number(profile.availableBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
