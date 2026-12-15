"use client";

import React from "react";
import { motion } from "framer-motion";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";

export const ACCENT = "#F48E2B";

export function formatMoney(value, currency = "USD") {
  if (value == null || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${currency || ""} ${n.toFixed(2)}`.trim();
  }
}

export function formatNumber(value) {
  if (value == null || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("en-US").format(Math.round(n));
}

export function formatPercent(value) {
  if (value == null || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return `${n.toFixed(2)}%`;
}

export function formatDate(value, withTime = false) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function Card({ children, className = "", title, action, icon: Icon }) {
  return (
    <section className={`min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm sm:rounded-2xl ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {Icon && <Icon size={15} className="shrink-0 text-slate-400" />}
            <h3 className="truncate text-[13px] font-semibold text-slate-800 sm:text-sm">{title}</h3>
          </div>
          {action ? <div className="min-w-0 w-full sm:w-auto">{action}</div> : null}
        </div>
      )}
      {children}
    </section>
  );
}

export function CardLink({ href, children }) {
  if (!href) return null;
  return <a href={href} className="text-[11px] font-medium text-slate-500 hover:text-orange-600">{children}</a>;
}

export function MetricCard({ label, value, sub, icon: Icon, tone = "default", index = 0, loading = false }) {
  const toneClass = tone === "warning" ? "text-amber-600" : tone === "danger" ? "text-red-600" : "text-slate-900";
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.24) }}
      className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4 lg:p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[11px] font-medium leading-snug text-slate-500 sm:text-[12px]">{label}</p>
        {Icon && <Icon size={15} className="mt-0.5 shrink-0 text-slate-300 sm:h-4 sm:w-4" />}
      </div>
      {loading ? (
        <div className="mt-2.5 h-6 w-20 animate-pulse rounded bg-slate-100 sm:mt-3 sm:h-7" />
      ) : (
        <p className={`mt-2 break-words text-base font-semibold leading-tight tracking-tight tabular-nums sm:text-xl lg:text-2xl ${toneClass}`}>{value ?? "—"}</p>
      )}
      <p className="mt-1.5 truncate text-[10px] leading-snug text-slate-400 sm:text-[11px]" title={typeof sub === "string" ? sub : undefined}>{sub || "\u00a0"}</p>
    </motion.div>
  );
}

export function StatusPill({ status, health }) {
  const raw = String(status || health || "unknown").toLowerCase();
  let cls = "bg-slate-100 text-slate-600";
  if (["active", "healthy", "granted", "completed", "success", "connected"].includes(raw)) cls = "bg-emerald-50 text-emerald-700";
  else if (["warning", "paused", "pending", "inactive", "unknown"].includes(raw)) cls = "bg-amber-50 text-amber-700";
  else if (["at-risk", "disabled", "restricted", "error", "rejected", "expired", "disconnected", "closed"].includes(raw)) cls = "bg-red-50 text-red-700";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${cls}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {String(status || health || "Unknown").replace(/_/g, " ")}
    </span>
  );
}

export function EmptyState({ icon: Icon = Inbox, title = "Nothing here yet", message, compact = false }) {
  return (
    <div className={`flex flex-col items-center justify-center px-4 text-center ${compact ? "py-8 sm:py-10" : "py-12 sm:py-14"}`}>
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-50 text-slate-400 sm:h-11 sm:w-11">
        <Icon size={18} />
      </span>
      <p className="mt-3 text-[13px] font-medium text-slate-700 sm:text-sm">{title}</p>
      {message && <p className="mt-1.5 max-w-xs text-[11px] leading-5 text-slate-400 sm:max-w-sm sm:text-xs">{message}</p>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-10 text-center sm:py-12">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-500 sm:h-11 sm:w-11"><AlertCircle size={18} /></span>
      <p className="mt-3 text-[13px] font-semibold text-slate-800 sm:text-sm">Unable to load Meta data</p>
      <p className="mt-1.5 max-w-md text-[11px] leading-5 text-slate-500 sm:text-xs">{message || "Meta API is unavailable or your token needs attention. No placeholder data is shown."}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-4 inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-200 sm:text-xs">Try again</button>
      )}
    </div>
  );
}

export function LoadingRows({ rows = 5, cols = 6 }) {
  return (
    <div className="divide-y divide-slate-100">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 px-4 py-3">
          {Array.from({ length: cols }).map((_, c) => (
            <div key={c} className={`h-3 animate-pulse rounded bg-slate-100 ${c === 1 ? "w-1/4" : "w-1/6"}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function Spinner({ size = 14 }) {
  return <Loader2 size={size} className="animate-spin" />;
}

export function Skeleton({ className = "", h = "3", w = "full" }) {
  return (
    <div className={`h-${h} animate-pulse rounded bg-slate-100 ${className}`} style={{ width: w === "full" ? "100%" : w }} />
  );
}

export function SkeletonLine({ className = "", h = "10", w = "full", count = 1 }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className={className} h={h} w={i === count - 1 ? "60%" : w} />
      ))}
    </div>
  );
}

export function SkeletonMetric({ index = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.24) }}
      className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4 lg:p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="h-3.5 w-16 animate-pulse rounded bg-slate-100 sm:h-4" />
        <div className="h-3.5 w-3.5 animate-pulse rounded bg-slate-100 sm:h-4 sm:w-4" />
      </div>
      <div className="mt-2.5 h-6 w-20 animate-pulse rounded bg-slate-100 sm:mt-3 sm:h-7" />
      <div className="mt-1.5 h-3 w-3/4 animate-pulse rounded bg-slate-100 sm:h-3.5" />
    </motion.div>
  );
}

export function SkeletonRow({ count = 8 }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3 border-b border-slate-100">
      <Skeleton className="w-24" h="3" />
      <Skeleton h="3" w="1/6" />
      <Skeleton h="3" w="1/4" />
      {Array.from({ length: count - 3 }).map((_, i) => (
        <Skeleton key={i} h="3" w="1/6" />
      ))}
    </div>
  );
}

export function SkeletonPage({ title = true, metrics = 6, rows = 5, cards = 3 }) {
  return (
    <div className="space-y-5">
      {title && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Skeleton h="3" w="32" className="text-slate-400" />
            <Skeleton h="5" w="48" className="text-slate-900" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton h="8" w="40" />
            <Skeleton h="8" w="24" />
          </div>
        </div>
      )}
      {metrics > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: metrics }).map((_, i) => (
            <SkeletonMetric key={i} index={i} />
          ))}
        </div>
      )}
      {rows > 0 && (
        <Card>
          <div className="border-b border-slate-100 px-3 py-3">
            <div className="flex items-center gap-2">
              <Skeleton h="8" w="24" />
              <Skeleton h="8" w="40" />
              <Skeleton h="8" w="32" />
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {Array.from({ length: rows }).map((_, i) => (
              <SkeletonRow key={i} />
            ))}
          </div>
        </Card>
      )}
      {cards > 0 && (
        <div className="grid gap-4 lg:grid-cols-3">
          {Array.from({ length: cards }).map((_, i) => (
            <Card key={i} className="p-4">
              <SkeletonLine count={3} />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-[12px] text-slate-500">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function Toggle({ checked, onChange, disabled, loading, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-label={label || "Toggle status"}
      disabled={disabled || loading}
      onClick={() => onChange?.(!checked)}
      className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full transition-colors ${checked ? "bg-orange-500" : "bg-slate-300"} ${disabled || loading ? "cursor-not-allowed opacity-60" : ""}`}
    >
      {loading ? (
        <span className="absolute left-1 h-2.5 w-2.5 animate-ping rounded-full bg-white" />
      ) : (
        <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${checked ? "translate-x-4" : "translate-x-0.5"}`} />
      )}
    </button>
  );
}

export function Select({ value, onChange, children, className = "", label }) {
  return (
    <label className={`relative inline-flex items-center ${className}`}>
      {label && <span className="sr-only">{label}</span>}
      <select
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        className="h-8 rounded-lg border border-slate-200 bg-white pl-2.5 pr-7 text-[11px] font-medium text-slate-600 outline-none transition hover:border-slate-300 focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
      >
        {children}
      </select>
    </label>
  );
}
