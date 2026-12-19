"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { auth } from "@/lib/firebaseClient";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import {
  Eye,
  EyeOff,
  Lock,
  Monitor,
  Smartphone,
  MoreVertical,
  MapPin,
  Globe,
  Clock,
  RefreshCw,
  LogOut,
} from "lucide-react";
import { getStoredSessionId } from "@/app/Component/Hooks/useLoginSession";
import Swal from "sweetalert2";
import { formatDate, formatDateTime } from "@/lib/dateFormat";

const PROFILE_QUERY_KEY = (uid) => ["admin", "my-account", "profile", uid];

function SkeletonAccount() {
  return (
    <div className="animate-pulse space-y-8" aria-label="Loading account">
      <div>
        <div className="h-3 w-16 rounded bg-slate-200" />
        <div className="mt-2 h-8 w-48 rounded bg-slate-200" />
        <div className="mt-2 h-4 w-64 rounded bg-slate-200" />
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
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
            <div className="mt-4">
              <div className="mb-1 h-3 w-12 rounded bg-slate-200" />
              <div className="h-[46px] rounded-xl bg-slate-200" />
            </div>
            <div className="mt-8 flex justify-end">
              <div className="h-11 w-36 rounded-xl bg-slate-200" />
            </div>
          </div>
        </div>
        <div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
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

function ChangePasswordCard({ email }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [pwSubmitting, setPwSubmitting] = useState(false);

  function validate() {
    const errors = {};
    if (!currentPassword) errors.currentPassword = "Current password is required.";
    if (!newPassword) {
      errors.newPassword = "New password is required.";
    } else if (newPassword.length < 6) {
      errors.newPassword = "New password must be at least 6 characters.";
    }
    if (!confirmPassword) {
      errors.confirmPassword = "Please confirm your new password.";
    } else if (newPassword && confirmPassword !== newPassword) {
      errors.confirmPassword = "Confirm password does not match new password.";
    }
    if (newPassword && currentPassword && newPassword === currentPassword) {
      errors.newPassword = "New password must be different from current password.";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setFieldErrors({});
    if (!validate()) return;
    const firebaseUser = auth?.currentUser;
    if (!firebaseUser || !email) {
      Swal.fire("Error", "You must be signed in to change your password.", "error");
      return;
    }
    setPwSubmitting(true);
    try {
      // Verify current password first — update only runs after successful re-auth.
      const credential = EmailAuthProvider.credential(email, currentPassword);
      await reauthenticateWithCredential(firebaseUser, credential);
      await updatePassword(firebaseUser, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFieldErrors({});
      Swal.fire("Updated!", "Your password has been changed successfully.", "success");
    } catch (err) {
      const code = err?.code || "";
      if (
        code === "auth/wrong-password" ||
        code === "auth/invalid-credential" ||
        code === "auth/invalid-login-credentials"
      ) {
        setFieldErrors({ currentPassword: "Current password is incorrect." });
      } else if (code === "auth/weak-password") {
        setFieldErrors({
          newPassword: "New password is too weak. Use at least 6 characters.",
        });
      } else if (code === "auth/requires-recent-login") {
        Swal.fire("Error", "Session expired. Please sign in again, then retry.", "error");
      } else {
        Swal.fire("Error", err?.message || "Failed to change password.", "error");
      }
    } finally {
      setPwSubmitting(false);
    }
  }

  const inputCls = (hasError) =>
    `w-full rounded-xl border px-4 py-3 pr-11 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500 ${
      hasError ? "border-red-400 bg-red-50/50" : "border-slate-200"
    }`;

  return (
    <form
      onSubmit={handleChangePassword}
      className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      noValidate
    >
      <div className="mb-1 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50">
          <Lock className="h-4 w-4 text-orange-600" />
        </span>
        <h2 className="text-lg font-bold text-slate-900">Change Password</h2>
      </div>
      <p className="mb-6 text-sm text-slate-500">
        Enter your current password to verify, then choose a new one.
      </p>

      <div className="space-y-5">
        <div>
          <label
            htmlFor="current-password"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Current Password *
          </label>
          <div className="relative">
            <input
              id="current-password"
              type={showCurrent ? "text" : "password"}
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              className={inputCls(fieldErrors.currentPassword)}
            />
            <button
              type="button"
              onClick={() => setShowCurrent((v) => !v)}
              aria-label={showCurrent ? "Hide current password" : "Show current password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.currentPassword && (
            <p className="mt-1.5 text-xs text-red-600">{fieldErrors.currentPassword}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="new-password"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            New Password *
          </label>
          <div className="relative">
            <input
              id="new-password"
              type={showNew ? "text" : "password"}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className={inputCls(fieldErrors.newPassword)}
            />
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              aria-label={showNew ? "Hide new password" : "Show new password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.newPassword ? (
            <p className="mt-1.5 text-xs text-red-600">{fieldErrors.newPassword}</p>
          ) : (
            <p className="mt-1.5 text-xs text-slate-400">
              Must be at least 6 characters and different from current password.
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="confirm-password"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Confirm New Password *
          </label>
          <div className="relative">
            <input
              id="confirm-password"
              type={showConfirm ? "text" : "password"}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className={inputCls(fieldErrors.confirmPassword)}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.confirmPassword && (
            <p className="mt-1.5 text-xs text-red-600">{fieldErrors.confirmPassword}</p>
          )}
        </div>
      </div>

      <div className="mt-8 flex justify-end">
        <button
          type="submit"
          disabled={pwSubmitting}
          className="rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-8 py-3 text-sm font-semibold text-white shadow-md transition hover:from-orange-700 hover:to-rose-700 disabled:opacity-50"
        >
          {pwSubmitting ? "Updating..." : "Update Password"}
        </button>
      </div>
    </form>
  );
}

function PersonalInfoCard({ uid, profile, user, settings }) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);
  const [displayName, setDisplayName] = useState(profile?.displayName || "");
  const [phoneNumber, setPhoneNumber] = useState(profile?.phoneNumber || "");
  const [submitting, setSubmitting] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);

  const fallbackGradient = `linear-gradient(135deg, ${
    settings?.primaryColor || "#135B9A"
  }, ${settings?.secondaryColor || "#F48E2B"})`;
  const accountStatus = profile?.accountStatus || profile?.status;

  async function handleUpdate(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(`/api/user/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, displayName, phoneNumber }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to update profile.");
      }
      if (data.user) {
        queryClient.setQueryData(PROFILE_QUERY_KEY(uid), data.user);
        setDisplayName(data.user.displayName || "");
        setPhoneNumber(data.user.phoneNumber || "");
      }
      Swal.fire("Updated!", "Your profile has been updated.", "success");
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
        body: JSON.stringify({ uid, avatar }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to update profile picture.");
      }
      if (data.user) {
        queryClient.setQueryData(PROFILE_QUERY_KEY(uid), data.user);
      }
      // Keep the avatar in sync everywhere it is rendered (e.g. the topbar).
      window.dispatchEvent(
        new CustomEvent("adbuzz:avatar-updated", {
          detail: { avatar: data.user?.avatar || null },
        })
      );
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
      Swal.fire(
        "Invalid file",
        "Please choose a PNG, JPG, WEBP or GIF image.",
        "warning"
      );
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      Swal.fire("Too large", "Profile picture must be smaller than 2 MB.", "warning");
      return;
    }
    const reader = new FileReader();
    reader.onload = () =>
      saveAvatar(String(reader.result), "Your profile picture has been updated.");
    reader.onerror = () =>
      Swal.fire("Error", "Could not read the selected image.", "error");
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
      if (result.isConfirmed) {
        saveAvatar(null, "Your profile picture has been removed.");
      }
    });
  }

  return (
    <form
      onSubmit={handleUpdate}
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <h2 className="mb-6 text-lg font-bold text-slate-900">Personal Information</h2>

      <div className="mb-6 flex items-center gap-4 border-b border-slate-100 pb-6">
        {profile?.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={profile.avatar}
            alt="Profile picture"
            className="h-16 w-16 rounded-full border border-slate-200 object-cover"
          />
        ) : (
          <div
            className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full text-xl font-bold text-white"
            style={{ background: fallbackGradient }}
          >
            AB
          </div>
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">Profile picture</p>
          <p className="mt-0.5 text-xs text-slate-500">
            PNG, JPG, WEBP or GIF. Max 2 MB.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarSaving}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-orange-400 hover:text-orange-600 disabled:opacity-50"
            >
              {avatarSaving
                ? "Uploading..."
                : profile?.avatar
                  ? "Change picture"
                  : "Upload picture"}
            </button>
            {profile?.avatar && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                disabled={avatarSaving}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
              >
                Remove
              </button>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleAvatarChange}
            className="hidden"
            aria-label="Upload profile picture"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="account-display-name"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Display Name
          </label>
          <input
            id="account-display-name"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your name"
            className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
          />
        </div>
        <div>
          <label
            htmlFor="account-phone-number"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Phone Number
          </label>
          <input
            id="account-phone-number"
            type="text"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="+1234567890"
            className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
          />
        </div>
      </div>
      <div className="mt-6">
        <label
          htmlFor="account-email"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Email
        </label>
        <input
          id="account-email"
          type="email"
          value={profile?.email || user?.email || ""}
          disabled
          className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500"
        />
        <p className="mt-1 text-xs text-slate-400">Email cannot be changed.</p>
      </div>
      {profile?.role && (
        <div className="mt-4">
          <label
            htmlFor="account-role"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Role
          </label>
          <input
            id="account-role"
            type="text"
            value={profile.role}
            disabled
            className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm capitalize text-slate-500"
          />
        </div>
      )}
      {accountStatus && (
        <div className="mt-4">
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Account Status
          </label>
          <span
            className={`inline-flex items-center rounded-lg px-3 py-1.5 text-sm font-medium capitalize ${
              accountStatus === "active"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-red-50 text-red-700"
            }`}
          >
            {accountStatus}
          </span>
        </div>
      )}
      <div className="mt-8 flex justify-end">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-8 py-3 text-sm font-semibold text-white shadow-md transition hover:from-orange-700 hover:to-rose-700 disabled:opacity-50"
        >
          {submitting ? "Saving..." : "Save Changes"}
        </button>
      </div>
    </form>
  );
}

function ActiveDevicesCard({ uid }) {
  const [currentSessionId] = useState(() => getStoredSessionId());
  const [openMenuId, setOpenMenuId] = useState(null);
  const [removingId, setRemovingId] = useState("");
  const queryClient = useQueryClient();
  const sessionsQueryKey = ["admin", "my-account", "login-sessions", uid];

  const sessionsQuery = useQuery({
    queryKey: sessionsQueryKey,
    queryFn: async () => {
      const res = await fetch(`/api/user/login-sessions?uid=${encodeURIComponent(uid)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to load devices.");
      }
      return data.sessions || [];
    },
    enabled: Boolean(uid),
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const sessions = sessionsQuery.data || [];
  const loadingSessions = sessionsQuery.isLoading;

  async function handleSignOutDevice(session) {
    setOpenMenuId(null);
    const confirm = await Swal.fire({
      title: "Sign out this device?",
      text: `${session.deviceName || "Device"} • ${session.browser || ""} will be removed from your active devices.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sign out",
      cancelButtonText: "Cancel",
    });
    if (!confirm.isConfirmed) return;
    setRemovingId(session.sessionId);
    try {
      const res = await fetch(
        `/api/user/login-sessions?uid=${encodeURIComponent(uid)}&sessionId=${encodeURIComponent(session.sessionId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to sign out device.");
      }
      Swal.fire("Done!", "Device signed out.", "success");
      queryClient.invalidateQueries({ queryKey: sessionsQueryKey });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setRemovingId("");
    }
  }

  function handleCopyIp(ip) {
    setOpenMenuId(null);
    const text = ip || "Unknown";
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    Swal.fire({
      icon: "success",
      title: "Copied!",
      text: `IP ${text} copied.`,
      timer: 1200,
      showConfirmButton: false,
    });
  }

  function formatLocation(s) {
    const parts = [s.city, s.country].filter(Boolean);
    return parts.length ? parts.join(", ") : "Unknown";
  }

  return (
    <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">
          Login Device History / Active Devices
        </h3>
        <button
          type="button"
          onClick={() => sessionsQuery.refetch()}
          disabled={loadingSessions}
          aria-label="Refresh devices"
          className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingSessions ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>
      <p className="mb-4 text-xs text-slate-500">
        Devices that have logged into your account.
      </p>

      {loadingSessions ? (
        <div className="animate-pulse space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
              <div className="h-4 w-28 rounded bg-slate-200" />
              <div className="mt-2 h-3 w-40 rounded bg-slate-200" />
              <div className="mt-2 h-3 w-32 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      ) : sessionsQuery.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Failed to load active devices.{" "}
          <button
            type="button"
            onClick={() => sessionsQuery.refetch()}
            className="font-semibold underline"
          >
            Retry
          </button>
        </div>
      ) : sessions.length === 0 ? (
        <p className="py-2 text-sm text-slate-500">
          No active devices found yet. Your logins will appear here.
        </p>
      ) : (
        <div className="max-h-[420px] space-y-3 overflow-y-auto">
          {sessions.map((s) => {
            const isCurrent = currentSessionId && s.sessionId === currentSessionId;
            const Icon = s.deviceType === "mobile" ? Smartphone : Monitor;
            const menuOpen = openMenuId === s.sessionId;
            return (
              <div
                key={s.sessionId || s._id}
                className="relative rounded-xl border border-slate-100 bg-slate-50 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white">
                      <Icon className="h-4 w-4 text-slate-600" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {s.deviceName || "Unknown device"}
                        </p>
                        {isCurrent && (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            This device
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                        <Globe className="h-3 w-3 shrink-0" />
                        {s.browser || "Unknown"}
                        {s.browserVersion ? ` ${s.browserVersion}` : ""} • {s.os || ""}
                      </p>
                    </div>
                  </div>
                  {!isCurrent && (
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(menuOpen ? null : s.sessionId)}
                        aria-label={`Manage ${s.deviceName || "device"}`}
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                        className="rounded-lg border border-transparent p-1.5 text-slate-400 hover:border-slate-200 hover:bg-white hover:text-slate-700"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>
                      {menuOpen && (
                        <>
                          <button
                            type="button"
                            aria-label="Close menu"
                            onClick={() => setOpenMenuId(null)}
                            className="fixed inset-0 z-10 cursor-default"
                          />
                          <div
                            role="menu"
                            className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => handleCopyIp(s.ip)}
                              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                              <Globe className="h-3.5 w-3.5" /> Copy IP address
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              disabled={removingId === s.sessionId}
                              onClick={() => handleSignOutDevice(s)}
                              className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              {removingId === s.sessionId
                                ? "Signing out..."
                                : "Sign out this device"}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
                <div className="mt-3 space-y-1.5 border-t border-slate-200/70 pt-3 text-xs text-slate-500">
                  <p className="flex items-center justify-between gap-2">
                    <span>IP address</span>
                    <span className="font-mono font-medium text-slate-700">
                      {s.ip || "Unknown"}
                    </span>
                  </p>
                  <p className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> Location
                    </span>
                    <span className="text-right font-medium text-slate-700">
                      {formatLocation(s)}
                    </span>
                  </p>
                  <p className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" /> Last login
                    </span>
                    <span className="text-right font-medium text-slate-700">
                      {s.lastActiveAt ? formatDateTime(s.lastActiveAt) : "Unknown"}
                    </span>
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminMyAccountPage() {
  const { user, loading: authLoading } = useAuth();
  const settings = useSettings();
  const uid = user?.uid;

  const profileQuery = useQuery({
    queryKey: PROFILE_QUERY_KEY(uid),
    queryFn: async () => {
      const res = await fetch(`/api/user/profile?uid=${encodeURIComponent(uid)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.user) {
        throw new Error(data.message || "Failed to load profile.");
      }
      return data.user;
    },
    enabled: Boolean(uid),
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const profile = profileQuery.data;

  if (authLoading) {
    return <div className="py-10 font-medium text-slate-600">Loading account...</div>;
  }

  if (!uid) return null;

  if (profileQuery.isLoading && !profile) {
    return <SkeletonAccount />;
  }

  if (!profile) {
    return (
      <div>
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary">
            Account
          </p>
          <h1 className="mt-0.5 text-xl font-bold text-slate-900 sm:text-2xl">
            My Account
          </h1>
          <p className="mt-1 text-sm text-slate-600">Manage your account details.</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>
            {profileQuery.error?.message || "Failed to load account details."}
          </span>
          <button
            type="button"
            onClick={() => profileQuery.refetch()}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary">
          Account
        </p>
        <h1 className="mt-0.5 text-xl font-bold text-slate-900 sm:text-2xl">
          My Account
        </h1>
        <p className="mt-1 text-sm text-slate-600">Manage your account details.</p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <PersonalInfoCard
            key={uid}
            uid={uid}
            profile={profile}
            user={user}
            settings={settings}
          />
          <ChangePasswordCard email={profile?.email || user?.email || ""} />
        </div>

        <div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="mb-4 text-sm font-bold text-slate-900">Account Details</h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Joined</span>
                <span className="font-medium text-slate-700">
                  {profile?.createdAt ? formatDate(profile.createdAt) : "N/A"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Last Login</span>
                <span className="font-medium text-slate-700">
                  {profile?.lastLoginAt ? formatDate(profile.lastLoginAt) : "N/A"}
                </span>
              </div>
              {profile?.availableBalance !== undefined && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Balance</span>
                  <span className="font-medium text-emerald-700">
                    $
                    {Number(profile.availableBalance || 0).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                    })}
                  </span>
                </div>
              )}
            </div>
          </div>
          <ActiveDevicesCard uid={uid} />
        </div>
      </div>
    </div>
  );
}
