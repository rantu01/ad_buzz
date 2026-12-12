"use client";

import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  EmptyState, ErrorState, LoadingRows, StatusPill, Toggle, formatDate,
  formatMoney, formatNumber,
} from "./ui";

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

  if (loading) return <LoadingRows rows={7} cols={9} />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (!campaigns.length) return <EmptyState title={emptyTitle} message={emptyMessage} />;

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-[10px] uppercase tracking-wide text-slate-500">
              <th className="w-8 px-3 py-2.5">
                <input type="checkbox" aria-label="Select all campaigns" checked={allChecked} onChange={(e) => toggleAll(e.target.checked)} className="h-3.5 w-3.5 accent-orange-500" />
              </th>
              <th className="w-12 px-2 py-2.5">On/Off</th>
              <th className="px-3 py-2.5">{entityLabel === "ads" ? "Ad" : entityLabel === "ad sets" ? "Ad Set" : "Campaign"}</th>
              <th className="px-3 py-2.5">Delivery</th>
              <th className="px-3 py-2.5 text-right">Results · Website Purchases</th>
              <th className="px-3 py-2.5 text-right">Cost Per Result</th>
              <th className="px-3 py-2.5 text-right">Budget</th>
              <th className="px-3 py-2.5 text-right">Amount Spent</th>
              <th className="px-3 py-2.5 text-right">Reach</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((c) => {
              const isActive = String(c.status || "").toUpperCase() === "ACTIVE";
              return (
                <tr key={c.id} className="text-[11px] text-slate-700 transition hover:bg-slate-50/60">
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Select ${c.name}`}
                      checked={selected.includes(c.id)}
                      onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)))}
                      className="h-3.5 w-3.5 accent-orange-500"
                    />
                  </td>
                  <td className="px-2 py-2.5">
                    <Toggle
                      checked={isActive}
                      disabled={!canToggle || ["ARCHIVED", "DELETED"].includes(String(c.status))}
                      loading={busyId === c.id}
                      label={`${isActive ? "Pause" : "Enable"} ${c.name}`}
                      onChange={(next) => onToggle?.(c, next ? "ACTIVE" : "PAUSED")}
                    />
                  </td>
                  <td className="max-w-[260px] px-3 py-2.5">
                    <div className="flex items-start gap-2">
                      {c.thumbnailUrl && (
                        <div className="flex-shrink-0 w-16 h-16 relative overflow-hidden rounded bg-slate-100" aria-hidden="true">
                          <img
                            src={c.thumbnailUrl}
                            alt=""
                            loading="lazy"
                            className="w-full h-full object-cover transition-opacity duration-200"
                            style={{ opacity: 0 }}
                            onLoad={(e) => { e.currentTarget.style.opacity = 1; }}
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        {onPreview ? (
                          <button
                            type="button"
                            onClick={() => onPreview(c)}
                            className="max-w-full truncate block text-left font-medium text-slate-800 underline decoration-transparent underline-offset-2 hover:text-primary hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            title={`Preview ${c.name}`}
                            aria-label={`Preview ad: ${c.name}`}
                          >
                            {c.name}
                          </button>
                        ) : (
                          <p className="truncate font-medium text-slate-800" title={c.name}>{c.name}</p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <StatusPill status={isActive ? "Active" : c.status} />
                          {c.objective && <span className="text-[9px] text-slate-400">{String(c.objective).toLowerCase().replace(/_/g, " ")}</span>}
                          {c.createdTime && <span className="text-[9px] text-slate-400">{formatDate(c.createdTime)}</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5"><StatusPill status={c.delivery || c.effectiveStatus} /></td>
                  <td className="px-3 py-2.5 text-right font-medium">{formatNumber(c.results)}</td>
                  <td className="px-3 py-2.5 text-right">{formatMoney(c.costPerResult, currency)}</td>
                  <td className="px-3 py-2.5 text-right">{c.budget != null ? formatMoney(c.budget, currency) : <span className="text-slate-400">—</span>}</td>
                  <td className="px-3 py-2.5 text-right font-medium">{formatMoney(c.amountSpent, currency)}</td>
                  <td className="px-3 py-2.5 text-right">{formatNumber(c.reach)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(serverPaged || pageCount > 1) && (
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-[10px] text-slate-500">
          <span>
            {selected.length} selected · {serverPaged
              ? (pagination.total != null ? `${pagination.total} ${entityLabel}` : `${campaigns.length} loaded`)
              : `${campaigns.length} ${entityLabel}`}
          </span>
          {serverPaged ? (
            <div className="flex items-center gap-1">
              <button disabled={!pagination.hasPrevious || loadingMore} onClick={onPrevious} className="rounded p-1 hover:bg-slate-100 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={14} /></button>
              <span>Page {pagination.page || 1}{loadingMore ? " · loading" : ""}</span>
              <button disabled={!pagination.hasMore || loadingMore} onClick={onNext} className="rounded p-1 hover:bg-slate-100 disabled:opacity-40" aria-label="Next page"><ChevronRight size={14} /></button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <button disabled={safePage === 1} onClick={() => setPage((p) => p - 1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={14} /></button>
              <span>Page {safePage} of {pageCount}</span>
              <button disabled={safePage === pageCount} onClick={() => setPage((p) => p + 1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-40" aria-label="Next page"><ChevronRight size={14} /></button>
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
