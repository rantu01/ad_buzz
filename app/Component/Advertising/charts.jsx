"use client";

import React from "react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { EmptyState, ErrorState, LoadingRows, formatMoney, formatNumber, formatPercent } from "./ui";

const METRIC_FORMAT = {
  spend: (v) => formatMoney(v),
  results: (v) => formatNumber(v),
  reach: (v) => formatNumber(v),
  clicks: (v) => formatNumber(v),
  impressions: (v) => formatNumber(v),
  ctr: (v) => formatPercent(v),
};

export function PerformanceChart({ points = [], metric = "spend", loading = false, height }) {
  const fmt = METRIC_FORMAT[metric] || formatNumber;
  const heightClass = height ? "" : "h-[220px] sm:h-[280px] lg:h-[300px]";
  if (loading) return <div className={`px-4 py-6 ${heightClass}`} style={height ? { height } : undefined}><LoadingRows rows={6} cols={1} /></div>;
  if (!points.length) {
    return <EmptyState icon={AreaChart} title="No performance data" message="Meta returned no data points for this account and date range." />;
  }
  return (
    <div style={height ? { height } : undefined} className={`w-full px-2 pb-2 pt-3 sm:px-3 sm:pt-4 ${heightClass}`}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={points} margin={{ top: 4, right: 12, left: 0, bottom: 4 }}>
          <defs>
            <linearGradient id="advArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F48E2B" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#F48E2B" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#eef1f5" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 10, fill: "#94a3b8" }}
            tickLine={false}
            axisLine={false}
            minTickGap={28}
            tickFormatter={(v) => String(v).slice(5)}
          />
          <YAxis
            tick={{ fontSize: 10, fill: "#94a3b8" }}
            tickLine={false}
            axisLine={false}
            width={52}
            tickFormatter={(v) => (metric === "spend" ? `$${Math.round(v)}` : formatNumber(v))}
          />
          <Tooltip
            contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 11, boxShadow: "0 8px 24px rgba(15,23,42,.08)" }}
            labelStyle={{ color: "#64748b", fontSize: 10 }}
            formatter={(value) => [fmt(value), metric.charAt(0).toUpperCase() + metric.slice(1)]}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="#F48E2B"
            strokeWidth={2}
            fill="url(#advArea)"
            dot={false}
            activeDot={{ r: 3, fill: "#F48E2B" }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

const LABELS = {
  facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network",
  messenger: "Messenger", facebook_stories: "Facebook Stories", instagram_stories: "Instagram Stories",
  facebook_feed: "Facebook Feed", instagram_feed: "Instagram Feed",
  male: "Men", female: "Women", unknown: "Unknown",
  "13-17": "13–17", "18-24": "18–24", "25-34": "25–34", "35-44": "35–44",
  "45-54": "45–54", "55-64": "55–64", "65+": "65+",
  "25-44": "25–44", "18-34": "18–34", "35-54": "35–54",
  mobile_app: "Mobile App", desktop: "Desktop", mobile_web: "Mobile Web",
  ipad: "iPad", android_app: "Android App",
};

export function labelFor(key) {
  return LABELS[String(key)] || String(key || "Unknown").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const COLORS = ["#F48E2B", "#FBBF24", "#94A3B8", "#3B82F6", "#10B981", "#8B5CF6", "#EC4899"];

export function BreakdownBars({ rows = [], loading = false, currency = "USD", emptyMessage = "No breakdown data available from Meta for this period.", error = null, onRetry }) {
  if (loading) return <LoadingRows rows={4} cols={2} />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  const list = (rows || []).filter((r) => Number(r.spend) > 0 || Number(r.impressions) > 0);
  if (!list.length) return <EmptyState compact icon={AreaChart} title="No data" message={emptyMessage} />;
  const max = Math.max(...list.map((r) => Number(r.spend) || 0), 1);
  return (
    <div className="space-y-3 px-3.5 py-3.5 sm:px-4 sm:py-4">
      {list.map((row, i) => (
        <div key={`${row.key}-${i}`}>
          <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
            <span className="truncate font-medium text-slate-600">{labelFor(row.key)}</span>
            <span className="shrink-0 text-slate-500">{formatMoney(row.spend, currency)} <span className="text-slate-400">· {Number(row.pct || 0).toFixed(1)}%</span></span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(1, (Number(row.spend || 0) / max) * 100)}%`, backgroundColor: COLORS[i % COLORS.length] }} />
          </div>
        </div>
      ))}
    </div>
  );
}
