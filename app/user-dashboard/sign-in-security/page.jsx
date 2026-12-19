"use client";

import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { ChangePasswordCard, ActiveDevicesCard } from "../components/AccountSecurityCards";

export default function SignInSecurityPage() {
  const { user, loading: authLoading } = useAuth();

  if (authLoading) {
    return <div className="py-10 font-medium text-slate-600">Loading security settings...</div>;
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 sm:text-sm">My Account</p>
        <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl lg:text-3xl">Sign-in &amp; Security</h1>
        <p className="mt-1 text-xs text-slate-600 sm:text-sm">Update your password and review devices that have access to your account.</p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ChangePasswordCard email={user?.email || ""} />
        </div>
        <div>
          <ActiveDevicesCard uid={user?.uid} />
        </div>
      </div>
    </div>
  );
}
