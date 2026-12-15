"use client";

import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  EmptyState, ErrorState, LoadingRows, StatusPill, Toggle, formatDate,
  formatMoney, formatNumber,
} from "./ui";

function CampaignCardSkeleton() {
  return (
    <div className="divide-y divide-slate-100 md:hidden">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="space-y-2.5 p-3.5 animate-pulse">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <div className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded bg-slate-100" />
              <div className="h-12 w-12 shrink-0 rounded-md bg-slate-100" />
              <div className="min-w-0 flex-1">
                <div className="h-3.5 w-2/3 rounded bg-slate-100" />
                <div className="mt-2 flex gap-1.5">
                  <div className="h-4 w-14 rounded-full bg-slate-100" />
                  <div className="h-4 w-16 rounded bg-slate-100" />
                </div>
              </div>
            </div>
            <div className="h-4 w-8 shrink-0 rounded-full bg-slate-100" />
          </div>
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2">
            <div><div className="h-2.5 w-10 rounded bg-slate-100" /><div className="mt-1.5 h-3.5 w-14 rounded bg-slate-100" /></div>
            <div><div className="h-2.5 w-10 rounded bg-slate-100" /><div className="mt-1.5 h-3.5 w-14 rounded bg-slate-100" /></div>
            <div><div className="ml-auto h-2.5 w-10 rounded bg-slate-100" /><div className="mt-1.5 ml-auto h-3.5 w-14 rounded bg-slate-100" /></div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function CampaignTable({
  campaigns = [], loading = false, error = null, currency = "USD",
  onToggle, busyId = null, canToggle = true, onRetry, emptyTitle = "No campaigns found",
  emptyMessage = "This ad account has no campaigns for the selected filters.",
  pagination = null, onNext, onPrevious, loadingMore = false, onPreview = null,
  entityLabel = "campaigns",
}) {
  const [selected, setSelected] = useState([]);
  const [page, setPage] = useState(1);
  const perPage = 12;
  const serverPaged = Boolean(pagination);
  const pageCount = Math.max(1, Math.ceil(campaigns.length / perPage));
  const safePage = Math.min(page, pageCount);
  // Server-cursor mode receives exactly one page; never slice/pad it locally.
  const rows = serverPaged ? campaigns : campaigns.slice((safePage - 1) * perPage, safePage * perPage);
  const allChecked = rows.length > 0 && rows.every((c) => selected.includes(c.id));

  const toggleAll = (checked) => {
    const ids = rows.map((c) => c.id);
    setSelected((prev) => (checked ? [...new Set([...prev, ...ids])] : prev.filter((id) => !ids.includes(id))));
  };

  const toggleOne = (id, checked) => {
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  };

  if (loading) {
    return (
      <>
        <CampaignCardSkeleton />
        <div className="hidden md:block">
          <LoadingRows rows={7} cols={9} />
        </div>
      </>
    );
  }
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!campaigns.length) return <EmptyState title={emptyTitle} message={emptyMessage} />;

  const entitySingular = entityLabel === "ads" ? "ad" : entityLabel === "ad sets" ? "ad set" : "campaign";
  const nameColumnLabel = entityLabel === "ads" ? "Ad" : entityLabel === "ad sets" ? "Ad Set" : "Campaign";

  const renderName = (c) => (
    onPreview ? (
      <button
        type="button"
        onClick={() => onPreview(c)}
        className="block max-w-full truncate text-left font-medium text-slate-800 underline decoration-transparent underline-offset-2 transition hover:text-primary hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        title={`Preview ${c.name}`}
        aria-label={`Preview ad: ${c.name}`}
      >
        {c.name}
      </button>
    ) : (
      <p className="truncate font-medium text-slate-800" title={c.name}>{c.name}</p>
    )
  );

  return (
    <div className="min-w-0">
      {/* Mobile compact card view (< md) */}
      <div className="md:hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/40 px-3.5 py-2.5 text-[11px] text-slate-500">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              aria-label={`Select all ${entityLabel}`}
              checked={allChecked}
              onChange={(e) => toggleAll(e.target.checked)}
              className="h-3.5 w-3.5 accent-orange-500"
            />
            <span>Select page</span>
          </label>
          <span className="tabular-nums">{selected.length} selected</span>
        </div>
        <div className="divide-y divide-slate-100">
          {rows.map((c) => {
            const isActive = String(c.status || "").toUpperCase() === "ACTIVE";
            return (
              <article key={c.id} className="space-y-2.5 p-3.5">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Select ${c.name}`}
                      checked={selected.includes(c.id)}
                      onChange={(e) => toggleOne(c.id, e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-orange-500"
                    />
                    {c.thumbnailUrl && (
                      <div className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded-md bg-slate-100" aria-hidden="true">
                        <img
                          src={c.thumbnailUrl}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition-opacity duration-200"
                          style={{ opacity: 0 }}
                          onLoad={(e) => { e.currentTarget.style.opacity = 1; }}
                          onError={(e) => { e.currentTarget.style.display = "none"; }}
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      {renderName(c)}
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <StatusPill status={isActive ? "Active" : c.status} />
                        {c.objective && <span className="text-[10px] text-slate-400">{String(c.objective).toLowerCase().replace(/_/g, " ")}</span>}
                        {c.createdTime && <span className="text-[10px] text-slate-400">{formatDate(c.createdTime)}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 pt-0.5">
                    <Toggle
                      checked={isActive}
                      disabled={!canToggle || ["ARCHIVED", "DELETED"].includes(String(c.status))}
                      loading={busyId === c.id}
                      label={`${isActive ? "Pause" : "Enable"} ${c.name}`}
                      onChange={(next) => onToggle?.(c, next ? "ACTIVE" : "PAUSED")}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                  <div className="min-w-0">
                    <p className="text-slate-400">Spent</p>
                    <p className="mt-0.5 truncate font-semibold tabular-nums text-slate-800">{formatMoney(c.amountSpent, currency)}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-400">Results</p>
                    <p className="mt-0.5 truncate font-semibold tabular-nums text-slate-800">{formatNumber(c.results)}</p>
                  </div>
                  <div className="min-w-0 text-right">
                    <p className="text-slate-400">Reach</p>
                    <p className="mt-0.5 truncate font-semibold tabular-nums text-slate-800">{formatNumber(c.reach)}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[11px]">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-slate-500">
                    <span className="tabular-nums">Budget: <span className="font-medium text-slate-700">{c.budget != null ? formatMoney(c.budget, currency) : "—"}</span></span>
                    <span className="tabular-nums">Cost/result: <span className="font-medium text-slate-700">{formatMoney(c.costPerResult, currency)}</span></span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400">Delivery</span>
                    <StatusPill status={c.delivery || c.effectiveStatus} />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Tablet & desktop table view (md+) */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[980px] border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-[10px] uppercase tracking-wide text-slate-500 sm:text-[11px]">
              <th className="w-10 px-3 py-2.5 sm:px-4">
                <input type="checkbox" aria-label={`Select all ${entityLabel}`} checked={allChecked} onChange={(e) => toggleAll(e.target.checked)} className="h-3.5 w-3.5 accent-orange-500" />
              </th>
              <th className="w-14 px-2 py-2.5 sm:px-3">On/Off</th>
              <th className="px-3 py-2.5 sm:px-4">{nameColumnLabel}</th>
              <th className="px-3 py-2.5 sm:px-4">Delivery</th>
              <th className="px-3 py-2.5 text-right sm:px-4">Results · Website Purchases</th>
              <th className="px-3 py-2.5 text-right sm:px-4">Cost Per Result</th>
              <th className="px-3 py-2.5 text-right sm:px-4">Budget</th>
              <th className="px-3 py-2.5 text-right sm:px-4">Amount Spent</th>
              <th className="px-3 py-2.5 text-right sm:px-4">Reach</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((c) => {
              const isActive = String(c.status || "").toUpperCase() === "ACTIVE";
              return (
                <tr key={c.id} className="text-[11px] text-slate-700 transition hover:bg-slate-50/60 sm:text-xs">
                  <td className="px-3 py-3 sm:px-4">
                    <input
                      type="checkbox"
                      aria-label={`Select ${c.name}`}
                      checked={selected.includes(c.id)}
                      onChange={(e) => toggleOne(c.id, e.target.checked)}
                      className="h-3.5 w-3.5 accent-orange-500"
                    />
                  </td>
                  <td className="px-2 py-3 sm:px-3">
                    <Toggle
                      checked={isActive}
                      disabled={!canToggle || ["ARCHIVED", "DELETED"].includes(String(c.status))}
                      loading={busyId === c.id}
                      label={`${isActive ? "Pause" : "Enable"} ${c.name}`}
                      onChange={(next) => onToggle?.(c, next ? "ACTIVE" : "PAUSED")}
                    />
                  </td>
                  <td className="max-w-[280px] px-3 py-3 sm:px-4">
                    <div className="flex items-start gap-2.5">
                      {c.thumbnailUrl && (
                        <div className="relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-md bg-slate-100 sm:h-16 sm:w-16" aria-hidden="true">
                          <img
                            src={c.thumbnailUrl}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover transition-opacity duration-200"
                            style={{ opacity: 0 }}
                            onLoad={(e) => { e.currentTarget.style.opacity = 1; }}
                            onError={(e) => { e.currentTarget.style.display = "none"; }}
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        {renderName(c)}
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <StatusPill status={isActive ? "Active" : c.status} />
                          {c.objective && <span className="text-[9px] text-slate-400 sm:text-[10px]">{String(c.objective).toLowerCase().replace(/_/g, " ")}</span>}
                          {c.createdTime && <span className="text-[9px] text-slate-400 sm:text-[10px]">{formatDate(c.createdTime)}</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 sm:px-4"><StatusPill status={c.delivery || c.effectiveStatus} /></td>
                  <td className="px-3 py-3 text-right font-medium tabular-nums sm:px-4">{formatNumber(c.results)}</td>
                  <td className="px-3 py-3 text-right tabular-nums sm:px-4">{formatMoney(c.costPerResult, currency)}</td>
                  <td className="px-3 py-3 text-right tabular-nums sm:px-4">{c.budget != null ? formatMoney(c.budget, currency) : <span className="text-slate-400">—</span>}</td>
                  <td className="px-3 py-3 text-right font-medium tabular-nums sm:px-4">{formatMoney(c.amountSpent, currency)}</td>
                  <td className="px-3 py-3 text-right tabular-nums sm:px-4">{formatNumber(c.reach)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {(serverPaged || pageCount > 1) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-3.5 py-3 text-[11px] text-slate-500 sm:px-4">
          <span className="min-w-0">
            {selected.length} selected · {serverPaged
              ? (pagination.total != null ? `${pagination.total} ${entityLabel}` : `${campaigns.length} loaded`)
              : `${campaigns.length} ${entityLabel}`}
          </span>
          {serverPaged ? (
            <div className="flex items-center gap-1.5">
              <button disabled={!pagination.hasPrevious || loadingMore} onClick={onPrevious} className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 sm:px-2.5" aria-label="Previous page">
                <ChevronLeft size={14} />
                <span className="hidden sm:inline">Prev</span>
              </button>
              <span className="px-1 tabular-nums text-slate-600">Page {pagination.page || 1}{loadingMore ? " · loading" : ""}</span>
              <button disabled={!pagination.hasMore || loadingMore} onClick={onNext} className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 sm:px-2.5" aria-label="Next page">
                <span className="hidden sm:inline">Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button disabled={safePage === 1} onClick={() => setPage((p) => p - 1)} className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 sm:px-2.5" aria-label="Previous page">
                <ChevronLeft size={14} />
                <span className="hidden sm:inline">Prev</span>
              </button>
              <span className="px-1 tabular-nums text-slate-600">Page {safePage} of {pageCount}</span>
              <button disabled={safePage === pageCount} onClick={() => setPage((p) => p + 1)} className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 sm:px-2.5" aria-label="Next page">
                <span className="hidden sm:inline">Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function toCsv(rows, columns) {
  const escape = (v) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map((c) => escape(c.label)).join(",");
  const body = rows.map((row) => columns.map((c) => escape(typeof c.value === "function" ? c.value(row) : row[c.value])).join(","));
  return [header, ...body].join("\n");
}

export function downloadCsv(filename, content) {
  const blob = new Blob(["\ufeff", content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
