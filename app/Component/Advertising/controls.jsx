"use client";

import React from "react";
import { CalendarDays, ChevronDown, RefreshCw, Check, Search } from "lucide-react";
import { Select, StatusPill, formatMoney } from "./ui";

export const RANGE_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last_7d", label: "Last 7 days" },
  { value: "last_14d", label: "Last 14 days" },
  { value: "last_30d", label: "Last 30 days" },
  { value: "last_90d", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "this_quarter", label: "This quarter" },
  { value: "this_year", label: "This year" },
  { value: "custom", label: "Custom range" },
];

export function DateRangeControl({ value, from, to, onChange, compact = false }) {
  const custom = value === "custom";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative inline-flex items-center">
        <CalendarDays size={13} className="pointer-events-none absolute left-2.5 text-slate-400" />
        <select
          aria-label="Date range"
          value={value || "last_30d"}
          onChange={(e) => onChange({ range: e.target.value, from, to })}
          className="h-8 appearance-none rounded-lg border border-slate-200 bg-white pl-7 pr-7 text-[11px] font-medium text-slate-600 outline-none hover:border-slate-300 focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
        >
          {RANGE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown size={12} className="pointer-events-none absolute right-2 text-slate-400" />
      </div>
      {custom && (
        <>
          <input
            type="date"
            aria-label="Start date"
            value={from || ""}
            onChange={(e) => onChange({ range: "custom", from: e.target.value, to })}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600 outline-none focus:border-orange-400"
          />
          <span className="text-[11px] text-slate-400">to</span>
          <input
            type="date"
            aria-label="End date"
            value={to || ""}
            onChange={(e) => onChange({ range: "custom", from, to: e.target.value })}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600 outline-none focus:border-orange-400"
          />
        </>
      )}
      {!compact && <span className="hidden text-[10px] text-slate-400 sm:inline">Data from Meta Marketing API</span>}
    </div>
  );
}

export function RefreshButton({ onClick, loading, label = "Refresh" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
    >
      <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
      {label}
    </button>
  );
}

export function AccountSelector({ accounts, value, onChange, label = "Ad account" }) {
  const selected = accounts.find((a) => String(a.metaAccountId || a.id) === String(value)) || null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative inline-flex max-w-full items-center">
        <select
          aria-label={label}
          value={value || ""}
          onChange={(e) => onChange?.(e.target.value)}
          className="h-9 max-w-[280px] appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-[12px] font-medium text-slate-700 outline-none hover:border-slate-300 focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
        >
          <option value="">Select an ad account</option>
          {accounts.map((a) => (
            <option key={a.id || a.metaAccountId} value={a.metaAccountId || a.id}>
              {a.name} · {String(a.metaAccountId || "").replace(/^act_/, "")}
            </option>
          ))}
        </select>
        <ChevronDown size={13} className="pointer-events-none absolute right-2.5 text-slate-400" />
      </div>
      {selected && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
          <StatusPill status={selected.status || selected.statusLabel || selected.accountStatus} health={selected.health} />
          <span className="text-[10px] text-slate-400">ID {String(selected.metaAccountId || "").replace(/^act_/, "")}</span>
          <span className="text-[10px] font-medium text-slate-500">{selected.currency || "USD"}</span>
          {selected.creditStatus === "available" && (
            <span className="text-[10px] text-slate-500">Credit {formatMoney(selected.credit ?? selected.prepaidBalance, selected.currency)}</span>
          )}
        </div>
      )}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search by name or ID", className = "" }) {
  return (
    <div className={`relative ${className}`}>
      <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        type="search"
        aria-label={placeholder}
        value={value || ""}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-7 pr-2 text-[11px] text-slate-600 outline-none placeholder:text-slate-400 focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
      />
    </div>
  );
}

export function MetricTabs({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-50 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded-md px-2.5 py-1 text-[10px] font-medium transition ${value === o.value ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ConfirmCheck({ checked }) {
  return checked ? <Check size={12} /> : null;
}
