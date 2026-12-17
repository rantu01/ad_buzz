"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import Pagination from "@/app/Component/Pagination";

const PAGE_SIZE = 10;

export default function AdminHelpCenterFeedbackPage() {
  const { user } = useAuth();
  const uid = user?.uid;
  const headers = { "x-user-id": uid || "" };

  const [stats, setStats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [articleFilter, setArticleFilter] = useState("all");
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const params = articleFilter !== "all" ? `?articleId=${articleFilter}` : "";
      const res = await fetch(`/api/admin/help-center/feedback${params}`, { headers, cache: "no-store" });
      const data = await res.json();
      if (data.success) setStats(data.stats || []);
    } catch {}
    finally { setLoading(false); }
  }, [uid, articleFilter]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const totalPages = Math.max(1, Math.ceil(stats.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = stats.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleFilterChange = (e) => {
    setArticleFilter(e.target.value);
    setPage(1);
  };

  return (
    <div>
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">Feedback</h1>
        <p className="text-sm text-slate-500">Article feedback statistics.</p>
      </div>

      {/* Filter */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <select
          value={articleFilter}
          onChange={handleFilterChange}
          className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-secondary/30"
        >
          <option value="all">All Articles</option>
          {stats.map((s) => (
            <option key={s.articleId} value={s.articleId}>
              {s.title}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 text-center text-slate-500">
          Loading feedback...
        </div>
      ) : stats.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 text-center text-slate-500">
          No feedback found.
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          {/* Mobile Compact Card View (< md) */}
          <div className="md:hidden divide-y divide-slate-100">
            {pageRows.map((s) => (
              <article key={s.articleId} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-slate-900" title={s.title}>
                      {s.title}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] font-semibold text-slate-700 tabular-nums">
                    {s.percentage}% helpful
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Yes</span>
                    <span className="font-medium text-green-600 tabular-nums">{s.yes}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">No</span>
                    <span className="font-medium text-red-600 tabular-nums">{s.no}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Total</span>
                    <span className="font-medium text-slate-700 tabular-nums">{s.total}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {/* Tablet & Desktop Table View (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap sm:px-4 sm:py-2.5">Article</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap sm:px-4 sm:py-2.5">Yes</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap sm:px-4 sm:py-2.5">No</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap sm:px-4 sm:py-2.5">Total</th>
                  <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap sm:px-4 sm:py-2.5">Helpful %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((s) => (
                  <tr key={s.articleId} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium text-slate-900 text-xs sm:text-sm sm:px-4 sm:py-3">{s.title}</td>
                    <td className="px-3 py-2.5 text-green-600 text-xs sm:text-sm sm:px-4 sm:py-3 tabular-nums">{s.yes}</td>
                    <td className="px-3 py-2.5 text-red-600 text-xs sm:text-sm sm:px-4 sm:py-3 tabular-nums">{s.no}</td>
                    <td className="px-3 py-2.5 text-slate-600 text-xs sm:text-sm sm:px-4 sm:py-3 tabular-nums">{s.total}</td>
                    <td className="px-3 py-2.5 text-slate-600 text-xs sm:text-sm sm:px-4 sm:py-3 tabular-nums">{s.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination — responsive, hidden when only 1 page */}
      <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
    </div>
  );
}
