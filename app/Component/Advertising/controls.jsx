"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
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
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="relative inline-flex min-w-0 items-center">
        <CalendarDays size={13} className="pointer-events-none absolute left-2.5 text-slate-400" />
        <select
          aria-label="Date range"
          value={value || "last_30d"}
          onChange={(e) => onChange({ range: e.target.value, from, to })}
          className="h-9 max-w-full appearance-none rounded-lg border border-slate-200 bg-white pl-7 pr-7 text-[11px] font-medium text-slate-600 outline-none transition hover:border-slate-300 focus:border-orange-400 focus:ring-2 focus:ring-orange-100 sm:h-8"
        >
          {RANGE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown size={12} className="pointer-events-none absolute right-2 text-slate-400" />
      </div>
      {custom && (
        <div className="flex min-w-0 w-full flex-wrap items-center gap-2 sm:w-auto">
          <input
            type="date"
            aria-label="Start date"
            value={from || ""}
            onChange={(e) => onChange({ range: "custom", from: e.target.value, to })}
            className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100 sm:h-8 sm:flex-none"
          />
          <span className="shrink-0 text-[11px] text-slate-400">to</span>
          <input
            type="date"
            aria-label="End date"
            value={to || ""}
            onChange={(e) => onChange({ range: "custom", from, to: e.target.value })}
            className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100 sm:h-8 sm:flex-none"
          />
        </div>
      )}
      {!compact && <span className="hidden text-[10px] text-slate-400 lg:inline">Data from Meta Marketing API</span>}
    </div>
  );
}

export function RefreshButton({ onClick, loading, label = "Refresh" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-200 disabled:opacity-60 sm:h-8"
    >
      <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
      <span>{label}</span>
    </button>
  );
}

const accountDisplayId = (account) => String(account?.metaAccountId || account?.id || "").replace(/^act_/, "");

export function AccountSelector({ accounts, value, onChange, label = "Ad account" }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [focusRequest, setFocusRequest] = useState(0);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const searchRef = useRef(null);
  const listId = useId();

  const selected = accounts.find((a) => String(a.metaAccountId || a.id) === String(value)) || null;

  // Match on the account name and on the ID both with and without its `act_` prefix.
  const filteredAccounts = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return accounts;
    return accounts.filter((a) => {
      const name = String(a?.name || "").toLowerCase();
      const rawId = String(a?.metaAccountId || a?.id || "").toLowerCase();
      return name.includes(term) || rawId.includes(term) || rawId.replace(/^act_/, "").includes(term);
    });
  }, [accounts, query]);

  // Keep the original "Select an ad account" option as the first entry so the
  // selection can still be cleared exactly as it could with the native select.
  const items = useMemo(() => {
    const list = [];
    if (!query.trim()) list.push({ value: "", name: "Select an ad account", id: "" });
    for (const a of filteredAccounts) {
      list.push({ value: String(a.metaAccountId || a.id), name: String(a.name || "Unnamed account"), id: accountDisplayId(a) });
    }
    return list;
  }, [filteredAccounts, query]);

  const activeIndexSafe = items.length ? Math.min(activeIndex, items.length - 1) : 0;
  const activeItemId = open && items.length ? `${listId}-option-${activeIndexSafe}` : undefined;

  const closeMenu = useCallback((restoreFocus = true) => {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
    if (restoreFocus) setFocusRequest((n) => n + 1);
  }, []);

  const openMenu = () => {
    setQuery("");
    const index = items.findIndex((item) => String(item.value) === String(value || ""));
    setActiveIndex(index >= 0 ? index : 0);
    setOpen(true);
  };

  const selectItem = (item) => {
    onChange?.(String(item.value));
    closeMenu();
  };

  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (focusRequest > 0) triggerRef.current?.focus();
  }, [focusRequest]);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-option-${activeIndexSafe}`)?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndexSafe, listId]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) closeMenu(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, closeMenu]);

  const handleSearchKeyDown = (event) => {
    const last = items.length - 1;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (i >= last ? 0 : i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i <= 0 ? last : i - 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(Math.max(last, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (items[activeIndexSafe]) selectItem(items[activeIndexSafe]);
    } else if (event.key === "Tab") {
      closeMenu(false);
    }
  };

  const triggerLabel = selected
    ? `${label}: ${String(selected.name || "Unnamed account")}${accountDisplayId(selected) ? `, ID ${accountDisplayId(selected)}` : ""}`
    : label;

  return (
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="relative inline-flex w-full min-w-0 items-center sm:w-auto sm:max-w-full" ref={rootRef}>
        <button
          ref={triggerRef}
          type="button"
          aria-label={triggerLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          onClick={() => (open ? closeMenu() : openMenu())}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!open) openMenu();
            }
          }}
          className="flex h-9 w-full min-w-0 items-center rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-left text-[12px] font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-orange-400 focus:ring-2 focus:ring-orange-100 sm:w-auto sm:max-w-[320px]"
        >
          <span className="min-w-0 truncate">{selected ? `${selected.name} · ${accountDisplayId(selected)}` : "Select an ad account"}</span>
          <ChevronDown size={13} className="pointer-events-none absolute right-2.5 shrink-0 text-slate-400" aria-hidden="true" />
        </button>
        {open && (
          <div className="absolute left-0 top-full z-30 mt-1.5 w-[min(320px,calc(100vw-2rem))] overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
            <div className="border-b border-slate-100 p-2">
              <div className="relative">
                <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  ref={searchRef}
                  type="search"
                  role="combobox"
                  aria-label={`Search ${label.toLowerCase()}s by name or ID`}
                  aria-haspopup="listbox"
                  aria-autocomplete="list"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-activedescendant={activeItemId}
                  autoComplete="off"
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setActiveIndex(0); }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search by name or account ID"
                  className="h-8 w-full rounded-md border border-slate-200 bg-white pl-7 pr-2 text-[11px] text-slate-700 outline-none placeholder:text-slate-400 focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
                />
              </div>
            </div>
            <div id={listId} role="listbox" aria-label={`${label} options`} className="max-h-60 overflow-y-auto p-1">
              {items.length === 0 ? (
                <div className="px-3 py-5 text-center">
                  <p className="text-[11px] font-medium text-slate-600">No matching account found</p>
                  <p className="mt-1 text-[10px] text-slate-400">Try a different name or account ID.</p>
                </div>
              ) : items.map((item, index) => {
                const isSelected = String(item.value) === String(value || "");
                return (
                  <div
                    key={item.value || "clear"}
                    id={`${listId}-option-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => selectItem(item)}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-[12px] ${
                      index === activeIndexSafe ? "bg-orange-50 text-orange-700" : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="min-w-0 truncate">{item.name}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {item.id && <span className="text-[10px] text-slate-400">ID {item.id}</span>}
                      {isSelected && <Check size={12} className="text-orange-500" aria-hidden="true" />}
                    </span>
                  </div>
                );
              })}
            </div>
            <span className="sr-only" role="status" aria-live="polite">
              {query.trim() ? `${filteredAccounts.length} matching account${filteredAccounts.length === 1 ? "" : "s"}` : ""}
            </span>
          </div>
        )}
      </div>
      {selected && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
          <StatusPill status={selected.status || selected.statusLabel || selected.accountStatus} health={selected.health} />
          <span className="text-[10px] text-slate-400">ID {accountDisplayId(selected)}</span>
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
        className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-7 pr-2 text-[11px] text-slate-600 outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:ring-2 focus:ring-orange-100 sm:h-8"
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
          className={`inline-flex min-h-[30px] items-center whitespace-nowrap rounded-md px-2.5 py-1.5 text-[10px] font-medium transition sm:min-h-0 sm:py-1 ${value === o.value ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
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
