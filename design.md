# Adsbuzz Official UI/UX Design System & Implementation Guideline

> **Version:** 1.0  
> **Project:** Adsbuzz (`ad-buzz`) — Meta Ad Account Spend Cap & Wallet Management Portal  
> **Stack:** Next.js 16.2.7 (App Router) · React 19.2.4 · Tailwind CSS v4 (`@tailwindcss/postcss`) · Lucide React · Recharts · Framer Motion · SweetAlert2 · TanStack React Query  
> **Scope:** Official design reference for all Admin (`app/(admin)/admin/*`) and Customer (`app/user-dashboard/*`) surfaces, plus shared public/auth pages (`app/(site)/*`, `app/help-center/*`).

---

## Table of Contents

- [A. Brand Identity](#a-brand-identity)
- [B. Typography System](#b-typography-system)
- [C. Component Design Guidelines](#c-component-design-guidelines)
- [D. Layout and Spacing System](#d-layout-and-spacing-system)
- [E. Responsive Design Rules](#e-responsive-design-rules)
- [F. Interaction and Animation Guidelines](#f-interaction-and-animation-guidelines)
- [G. Accessibility Guidelines](#g-accessibility-guidelines)
- [H. Implementation Rules](#h-implementation-rules)
- [I. Admin Dashboard Design Reference (`/admin`)](#i-admin-dashboard-design-reference-admin)

---

## A. Brand Identity

Adsbuzz uses a dual-accent SaaS identity: **Deep Brand Blue** for trust, primary actions, and navigation identity, paired with **Vibrant Brand Orange** for active highlights, energy, and key indicators, set over a **warm off-white content canvas** and anchored by a **dark navy-slate sidebar**.

### 1. Official Brand Colors (Extracted from `app/globals.css` & `SettingsProvider.jsx`)

| Token / CSS Variable | Exact HEX | Tailwind Class / Usage | Role |
|---|---|---|---|
| `--primary` | `#135B9A` | `bg-primary`, `text-primary`, `border-primary` | Official Primary Brand Blue (buttons, links, auth hero, active brand focus) |
| `--primary-100` | `#E8F0F8` | `bg-primary-100`, `text-primary-100` | Soft primary tint (hover fills, subtle badges, gradients) |
| `--primary-200` | `#C5D9ED` | `bg-primary-200`, `border-primary-200` | Light primary border / file button hover |
| `--primary-700` | `#0E4373` | `bg-primary-700`, `text-primary-700` | Primary hover / pressed state |
| `--secondary` | `#F48E2B` | `bg-secondary`, `text-secondary`, `border-secondary` | Official Secondary Brand Orange (`ACCENT` in `ui.jsx`, active sidebar nav, topbar eyebrow, chart bars) |
| `--secondary-100` | `#FEF0E0` | `bg-secondary-100` | Soft orange tint (icon containers, warm gradient stops) |
| `--secondary-200` | `#FCD9B0` | `bg-secondary-200` | Light orange border / accent highlight |
| `--secondary-700` | `#B86A10` | `bg-secondary-700`, `text-secondary-700` | High-contrast dark orange for text on light backgrounds |

> **Runtime Theme Injection (`app/Component/Settings/SettingsProvider.jsx`):**  
> On mount, `SettingsProvider` fetches `/api/settings` (backed by MongoDB `site_settings._id = "global"`) and dynamically overrides `--primary` and `--secondary` on `document.documentElement.style` using `settings.primaryColor || "#135B9A"` and `settings.secondaryColor || "#F48E2B"`. All new UI code **must** reference CSS variables (`var(--primary)`, `var(--secondary)`), Tailwind theme classes (`bg-primary`, `text-secondary`), or `useSettings()` rather than hardcoding unrelated colors.

### 2. Background, Surface & Sidebar Colors

| Surface | Existing Value(s) | Standardized Token / Rule |
|---|---|---|
| Root Body Background | `--background: #ffffff` (`app/globals.css`) | `#FFFFFF` |
| Admin Shell Canvas | `#F8F5F1` (`app/(admin)/admin/layout.js`) | `#F8F5F1` (Warm stone/cream SaaS canvas) |
| User Shell Canvas (loading/shell) | `#FFF8F3` (`app/user-dashboard/ClientLayout.js`) | `#FFF8F3` (Warm light cream) |
| Chat Canvas | `--chat-canvas: #f8fafc` (`slate-50`) | `#F8FAFC` |
| Card / Panel / Modal Surface | `#FFFFFF` (`bg-white`) | `#FFFFFF` |
| Elevated Table Header / Subtle Row | `bg-slate-50` (`#F8FAFC`) / `bg-slate-50/50` | `#F8FAFC` |
| Admin Sidebar Background | `bg-gradient-to-b from-[#101828] via-[#0F172A] to-[#111827]` | Deep Navy-Slate gradient (`#101828` → `#0F172A` → `#111827`) |
| User Sidebar Background | `#101829` (`app/user-dashboard/components/Sidebar.jsx`) | `#101829` (Keep consistent per shell) |
| Login Hero Gradient | `from-primary via-primary-700 to-[#0a2d4d]` | Primary Blue deep gradient |

### 3. Text & Muted Text Colors

| Hierarchy | Class / HEX | Usage |
|---|---|---|
| Root Foreground | `--foreground: #000000` | Base fallback only |
| Primary Headings & KPI Values | `text-slate-900` (`#0F172A`, also `--chat-ink`) | Page titles (`h1`), KPI numbers, primary card titles |
| Subheadings & Table Headers | `text-slate-800` (`#1E293B`), `text-slate-700` (`#334155`) | Card titles (`h2`/`h3`), `<th>` headers, body prose (`.notice-rich`) |
| Secondary Body / Labels | `text-slate-600` (`#475569`), `text-slate-500` (`#64748B`) | Subtitles, metric labels, form labels, secondary cell values |
| Muted / Helper / Captions | `text-slate-400` (`#94A3B8`) | Timestamps, helper captions, empty-state descriptions, chart axes |
| Dark Sidebar Text | `text-white`, `text-white/70` (default), `text-white/60` (nested), `text-white/40` (section label) | Sidebar navigation links and headers |

### 4. Border & Divider Colors

| Context | Existing Value(s) | Standardized Usage |
|---|---|---|
| Admin Header & Topbar Controls | `#E5DED6` (`border-[#E5DED6]`) | Warm neutral border matching `#F8F5F1` canvas |
| User Header & Topbar Controls | `#F1E7DF` (`border-[#F1E7DF]`) | Warm cream border matching `#FFF8F3` canvas |
| Standard Cards, Tables, Inputs | `border-slate-200` (`#E2E8F0`, also `--chat-border`) | Default outer border for cards, tables, buttons, inputs |
| Internal Card / Row Dividers | `border-slate-100` (`#F1F5F9`) | `divide-y divide-slate-100`, card header bottom border, footer border |
| Sidebar Dividers & Controls | `border-white/10`, Level Switcher `bg-slate-800 border-slate-700` | Dark sidebar separation |

### 5. Semantic & Status Colors

| State | Background | Text | Border / Indicator | Usage |
|---|---|---|---|---|
| **Success / Active / Approved / Healthy** | `bg-emerald-50` (`#ECFDF5`) / `bg-emerald-100` | `text-emerald-700` (`#047857`) / `text-emerald-600` (`#059669`) | `border-emerald-200` / `bg-emerald-500` dot | Active ad accounts, approved deposits, positive money values |
| **Warning / Pending / Paused / Scheduled** | `bg-amber-50` (`#FFFBEB`) / `bg-amber-100` | `text-amber-700` (`#B45309`) / `text-amber-600` (`#D97706`) | `border-amber-200` / `bg-amber-500` dot | Pending deposits, paused accounts, notification bell accent, warning KPIs |
| **Error / Disabled / Rejected / Unread Badge** | `bg-red-50` (`#FEF2F2`) / `bg-red-500` (badges) | `text-red-700` (`#B91C1C`) / `text-red-600` (`#DC2626`) / `text-red-500` (`#EF4444`) | `border-red-200` / `bg-red-500` dot | Disabled accounts, rejected deposits, destructive buttons, unread notification counters |
| **Informational / Open** | `bg-blue-50` (`#EFF6FF`) | `text-blue-700` (`#1D4ED8`) | `border-blue-200` | Open support tickets (`lib/ticketStages.js`), informational callouts |
| **Agent Reply / In Progress** | `bg-purple-50` / `bg-orange-50` | `text-purple-700` / `text-orange-700` | — | Ticket workflow stages (`lib/ticketStages.js`) |

### 6. Existing Branding Drift (Documented vs. Standardized)

During codebase analysis, a few legacy hardcoded oranges were observed alongside official `#F48E2B`:
- `app/globals.css` (`.chat-msg-row--out .chat-msg-bubble`, `--chat-accent`): `#f97316` (Tailwind `orange-500`)
- `app/(admin)/admin/components/Sidebar.jsx` (Level Switcher `Portal` button): `bg-orange-500` (`#f97316`)
- `app/(admin)/admin/deposits/page.jsx` (active filter button): `bg-[#F59E0B]` (Amber-500)
- `app/Component/Advertising/ui.jsx`: `ACCENT = "#F48E2B"` (matches official `--secondary`)

**Standardization Rule:** All new and polished components should use `var(--secondary)` / `settings?.secondaryColor || "#F48E2B"` for secondary brand highlights and `var(--primary)` / `settings?.primaryColor || "#135B9A"` for primary actions, reserving `#f97316` only where existing chat bubbles or legacy shared components explicitly require it.

### 7. Light / Dark Theme Support

- The codebase contains **zero** Tailwind `dark:` classes and no theme-switching provider.
- Adsbuzz uses a **fixed dual-polarity layout**: dark navy-slate navigation sidebar (`#0F172A`–`#101828`) paired with a light content area (`#F8F5F1` admin / `#FFF8F3` customer) and crisp `#FFFFFF` cards. Do not introduce a partial dark mode on individual pages.

### 8. Branding Rules

1. **Preserve the Logo:** Always render `settings?.logo || "/logo.jpeg"` with `alt="Adsbuzz"` (or `settings?.siteName || "Adsbuzz"`). Never replace or alter `/public/logo.jpeg` or `/public/favicon.png`.
2. **Never Invent Primary Colors:** Do not introduce teal, neon green, or violet as a new primary brand color.
3. **Dynamic Settings Respect:** Components that accept brand accent (sidebar active state, charts, topbar avatar gradient, eyebrow labels) should read `useSettings()` with fallbacks `#135B9A` (primary) and `#F48E2B` (secondary).

---

## B. Typography System

### 1. Font Families

Configured in `app/layout.js` and `app/globals.css`:
- **Sans Variable:** `Geist` (`--font-geist-sans`, Latin subset) mapped to `--font-sans` in `@theme inline`.
- **Mono Variable:** `Geist_Mono` (`--font-geist-mono`, Latin subset) mapped to `--font-mono` in `@theme inline`.
- **Existing Body Font (`app/globals.css` line 34):** `body { font-family: Arial, Helvetica, sans-serif; }` — note that because `body` sets `Arial, Helvetica, sans-serif`, `Geist` is only active where `font-sans` is explicitly used or if `body` inherits `--font-sans`. **Rule:** Do not globally rewrite `globals.css` body font without testing all pages; use `font-sans` where Geist is desired and `font-mono` for IDs/codes/hex values.
- **Rich Notice / Bilingual Bengali + English Font (`.notice-rich`):** `Arial, "Noto Sans Bengali", "SolaimanLipi", "Segoe UI", sans-serif` at `0.8125rem` (`13px`), `line-height: 1.75`.
- **Chat Emoji-Safe Stack (`.chat-interface`, `.internal-chat`):** `Arial, Helvetica, "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`.

### 2. Heading Hierarchy

| Element | Standard Admin / Portal Classes | Advertising Module (`ui.jsx`) | Usage |
|---|---|---|---|
| Topbar Shell Title | `text-lg font-semibold text-slate-900 sm:text-xl` | — | Topbar (`Adsbuzz Control Center`) |
| Topbar Eyebrow | `text-xs font-semibold uppercase tracking-[0.3em] text-secondary` | — | Topbar section indicator (`Dashboard`) |
| Page `h1` | `text-2xl font-semibold tracking-tight text-slate-900` (existing `text-2xl font-semibold`) | `text-lg font-semibold tracking-tight text-slate-900` | Main page heading |
| Page Subtitle | `text-sm text-slate-500` | `text-[12px] text-slate-500` | Descriptive line beneath `h1` |
| Section `h2` | `text-lg font-semibold text-slate-800` (or `text-base font-semibold text-slate-900`) | — | Major panel/chart section title |
| Card `h3` | `text-base font-semibold text-slate-800` | `text-[13px] font-semibold text-slate-800` | Card / table header title |
| Sidebar Group Label | `text-[11px] font-semibold uppercase tracking-[0.22em] text-white/40` (existing `text-xs ... tracking-[0.3em]`) | — | Sidebar `Navigation` section label |

### 3. Body, Secondary, Table & Data Typography

- **Body / Default UI:** `text-sm` (`14px`) `font-normal` or `font-medium` in `text-slate-700` / `text-slate-600`.
- **Table Headers (`<th>`):** `text-xs font-semibold uppercase tracking-wider text-slate-500` (modernized) or `text-sm font-semibold text-slate-700` (legacy tables). Always align text columns left (`text-left`), status/actions centered or aligned consistently (`text-center`), and numeric/currency columns right (`text-right`).
- **Table Body (`<td>`):** `text-sm` or `text-xs` (`12px`–`14px`), `text-slate-700` / `text-slate-800`.
- **Identifiers & References:** `font-mono text-xs text-slate-500` (e.g., Meta Account IDs, Transaction Refs, Reference IDs).
- **Numeric Alignment:** Always apply `tabular-nums` on KPI values, percentages, counts, ranks, and currency columns so digits align vertically.

### 4. Number, Currency & Date Formatting Conventions

- **USD Currency (`formatMoney`):** Two decimal places with locale grouping, prefixed with `$`:
  - Example: `$12,450.00` (`n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })` or `Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })`).
  - Micro-amounts (deposits in `deposits/page.jsx` may use up to 6 decimals when needed).
- **BDT Currency:** Displayed with `BDT` label or rate conversion using `settings.dollarRate` (default `129`).
- **Integers:** `Number(val || 0).toLocaleString()` (e.g., `1,240`).
- **Percentages:** `toFixed(2)%` for summary shares (`12.45%`) and `toFixed(1)%` for compact chart/breakdown bars.
- **Dates & Times (`lib/dateFormat.js` — Mandatory Single Source of Truth):**
  - `formatDate`: `DD/MM/YYYY` (e.g., `12/10/2026`)
  - `formatTime`: 24-hour `HH:mm:ss` (e.g., `14:30:05`)
  - `formatDateTime`: `DD/MM/YYYY, HH:mm:ss`
  - `formatMonthYear`: `MM/YYYY` (e.g., `10/2026`)
  - `formatWeekdayDate`: `Monday, 12/10/2026`

---

## C. Component Design Guidelines

### 1. Sidebar and Navigation
- **Width:** `w-72` (`288px`) on Admin (`lg:pl-72`), `w-64` (`256px`) on Customer (`lg:pl-64`).
- **Container:** Fixed left drawer (`fixed left-0 top-0 z-40 h-full flex-col`), hidden off-canvas (`-translate-x-full`) below `lg`, always visible (`lg:translate-x-0`) on desktop. Mobile backdrop: `bg-slate-950/50 backdrop-blur-[1px]`.
- **Header:** Bottom border `border-b border-white/10`, brand logo (`h-8 w-auto`).
- **Level Switcher (Admin):** Segmented pill (`bg-slate-800/90 border border-slate-700/80 p-1 rounded-xl`) with active button using brand `secondary` (`#F48E2B`) rather than generic Tailwind orange, and inactive using `text-slate-400 hover:text-white hover:bg-slate-700/70`.
- **Nav Items:**
  - `rounded-xl` or `rounded-2xl`, `px-3.5 py-2.5` (or `px-4 py-3`), `text-sm font-medium`.
  - Icon container: `h-8 w-8` or `h-9 w-9` `rounded-xl` (`bg-white/20` active, `bg-white/10` default).
  - Active item: background `secondary` (`#F48E2B`), `text-white`, subtle glow `shadow-[0_4px_14px_rgba(244,142,43,0.28)]`.
  - Expandable submenus (`Advertising`, `Settings`, `Help Center`): CSS grid accordion `grid-rows-[1fr]` / `grid-rows-[0fr]` with smooth `transition-all duration-200`, nested left border `border-l-2 border-white/10`.
  - Unread badges: `rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white` (`99+` cap).

### 2. Topbar and Page Headers
- **Topbar:** `sticky top-0 z-20 border-b border-[#E5DED6] bg-white/90 backdrop-blur-xl`.
  - Left: Mobile toggle button (`h-10 w-10` or `h-11 w-11`, `rounded-2xl border border-[#E5DED6]`) + Eyebrow (`text-xs font-semibold uppercase tracking-[0.28em] text-secondary`) + Title (`text-lg sm:text-xl font-semibold text-slate-900`).
  - Right: Action icon buttons (`relative inline-flex h-10 w-10 sm:h-11 sm:w-11 rounded-2xl border border-[#E5DED6] bg-white`) — **always** include `relative` so notification count badges position correctly on both mobile and desktop!
  - Account menu trigger: Avatar (`h-9 w-9 rounded-xl`) using `linear-gradient(135deg, primaryColor, secondaryColor)` fallback with `"AB"`, name + role label on `sm+`, `ChevronDown`.
- **Page Header:** Flex row (`flex-wrap items-start justify-between gap-3`) with `h1` title + `subtitle` on the left and contextual controls (date range, refresh, primary CTA) on the right.

### 3. Dashboard Cards and Statistic Cards
- **Standard Card:** `rounded-xl border border-slate-200 bg-white shadow-sm` (or `rounded-2xl` for prominent featured containers).
- **Card Header (when present):** `border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3`.
- **KPI / Statistic Card:**
  - Padding: `p-5` (standard admin) or `p-4` (compact 6-col advertising grid).
  - Structure: Top row with concise `text-sm font-medium text-slate-500` label + `h-9 w-9 rounded-xl` semantic icon badge (`10%` tinted background + icon color). Middle: `text-2xl font-bold text-slate-900 tabular-nums tracking-tight`. Bottom: `text-xs text-slate-400` subtext or delta/progress indicator.
  - Hover polish: `transition-all duration-200 hover:border-slate-300 hover:shadow-md`.

### 4. Primary and Secondary Buttons
- **Primary Button (Brand Blue):** `inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed`.
- **Accent / Highlight CTA (Brand Orange):** `rounded-xl text-white font-semibold shadow-sm transition hover:brightness-95` with `backgroundColor: secondary` (`#F48E2B`).
- **Secondary / Outline Button:** `inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50`.
- **Destructive Button:** `rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700` (or ghost `text-red-700 hover:bg-red-50`).
- **Icon-Only Action Button:** `h-9 w-9` or `h-10 w-10` `rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50`.

### 5. Tables and Data Grids
- **Wrapper:** `bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden`, inner `overflow-x-auto`.
- **Table Header (`<thead>`):** `bg-slate-50/90 border-b border-slate-200`, `th` padding `px-4 py-3`, `text-xs font-semibold uppercase tracking-wider text-slate-600` (or `text-sm font-semibold text-slate-700`), `whitespace-nowrap`. When inside a scrollable container (`max-h-[460px] overflow-y-auto`), use `sticky top-0 z-10 bg-slate-50`.
- **Table Rows (`<tbody>`):** `divide-y divide-slate-100`, row hover `hover:bg-slate-50/70 transition-colors`. Highlighted deep-link rows use `bg-amber-50/70 ring-1 ring-inset ring-amber-400/60`.
- **Cell Padding:** `px-4 py-3`. Use `tabular-nums` on numbers, `font-mono text-xs` on IDs, `whitespace-nowrap` on dates/amounts/badges, and `min-w-[180px]` on primary name columns.

### 6. Search Inputs and Filters
- **Search Input:** Full or constrained width with leading `Search` icon (`size={15}` in `text-slate-400`), `pl-9 pr-8 py-2`, `rounded-xl border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15`. Include clear (`X`) button when non-empty.
- **Filter Pills / Chips:** Horizontal flex-wrap (`gap-2`), active pill uses `bg-secondary text-white shadow-sm` (or `bg-slate-900 text-white` in dense toolbars), inactive uses `bg-white border border-slate-200 text-slate-600 hover:bg-slate-50`.

### 7. Dropdowns and Select Menus
- **Native `<select>` (`app/Component/Advertising/ui.jsx` & `controls.jsx`):** `h-8` (compact) or `h-10` (form), `rounded-lg` or `rounded-xl border border-slate-200 bg-white pl-3 pr-8 text-xs sm:text-sm font-medium text-slate-700 outline-none hover:border-slate-300 focus:border-primary focus:ring-2 focus:ring-primary/15`.
- **Popover / Action Menus (`Topbar.jsx`, `NotificationBell.jsx`, `AccountSelector`):** `rounded-2xl border border-[#E5DED6] bg-white shadow-xl z-40`, `max-w-[calc(100vw-2rem)]`, click-outside (`pointerdown`) + `Escape` key dismissal.

### 8. Modals and Dialogs
- **Custom Modal Shell (`notices/page.jsx`, `NoticeModal.jsx`):**
  - Backdrop: `fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-3 sm:p-4 backdrop-blur-sm`.
  - Panel: `flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl` (`max-w-lg` standard, `max-w-4xl` wide), animated with `.notice-modal-panel` (`180ms ease-out`).
  - Header: `border-b border-slate-100 px-5 py-4` with title, optional subtitle, and circular close `X` button.
- **Confirmation / Alert Dialogs:** `SweetAlert2` (`Swal.fire`) is the project standard for destructive confirmations and save toasts (`timer: 1200–1500, showConfirmButton: false`).

### 9. Forms and Form Controls
- **Labels:** `block text-sm font-medium text-slate-700 mb-1.5`.
- **Inputs / Textareas:** `w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 sm:py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary`.
- **Switches (`Toggle` in `ui.jsx`):** Pill switch `role="switch"` with `aria-checked`, `bg-orange-500` / `bg-secondary` when checked, `bg-slate-300` when unchecked.

### 10. Status Badges
- **Shape:** `inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold` (or `px-2 py-0.5 text-[10px]` inside dense tables) with optional `h-1.5 w-1.5 rounded-full bg-current opacity-75` dot (`StatusPill` in `ui.jsx`).
- **Color Mapping:** Use the semantic palette in Section A.5 (`emerald` = active/approved/healthy, `amber` = pending/paused/warning, `red` = disabled/rejected/at-risk, `blue` = open, `slate` = closed/archived/draft).

### 11. Tabs and Pagination
- **Pagination (`app/Component/Pagination.jsx`):** Centered `Previous` / `Page X of Y` / `Next` buttons (`px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700`). Reuse this component everywhere pagination is needed.
- **Tabs:** Segmented control (`bg-slate-100 p-1 rounded-xl`) or bottom-bordered tab bar (`border-b border-slate-200`) with `border-b-2 border-secondary text-slate-900` active indicator.

### 12. Charts and Data Visualizations
- **Library:** `recharts` (`^3.11.3`) is installed and preferred for responsive charts (`ResponsiveContainer`, `BarChart`, `AreaChart`, `CartesianGrid`, `XAxis`, `YAxis`, `Tooltip`).
- **Styling:**
  - Gridlines: `CartesianGrid stroke="#eef1f5" vertical={false}` (`strokeDasharray="3 3"` optional).
  - Axes: `tick={{ fontSize: 11, fill: "#64748b" }}`, `tickLine={false}`, `axisLine={false}`.
  - Primary Data Series: `secondary` (`#F48E2B`) for top-up / advertising spend bars and areas; `primary` (`#135B9A`) for comparison / secondary series.
  - Multi-series Palette (`charts.jsx`): `["#F48E2B", "#135B9A", "#10B981", "#3B82F6", "#FBBF24", "#8B5CF6", "#EC4899"]`.
  - Tooltips: Dark slate (`bg-slate-900 text-white rounded-xl shadow-xl`) or crisp white (`bg-white border border-slate-200 rounded-xl shadow-lg`) showing formatted date/month, exact count, and formatted USD value.

### 13. Tooltips and Notifications
- **Notification Bell (`app/Component/Notifications/NotificationBell.jsx`):** Shared across admin and customer topbars. Groups notifications by category (`ticket`, `deposit`, `request`, `chat`, `notice`, `other`), supports sound mute toggle and "Mark all read", highlights unread rows with `bg-amber-50/60` + red dot.
- **Toast / Alert Feedback:** `SweetAlert2` for user-initiated CRUD actions; inline alert banners (`rounded-xl border border-red-200 bg-red-50`) for page-level API errors.

### 14. Loading States and Skeletons
- **Full-Shell Auth Guard Loader:** Centered spinner (`animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full`) on `#F8F5F1` (admin) or `#FFF8F3` (user).
- **Content Skeletons:** Match the exact geometry of the loaded UI (`animate-pulse`, `bg-slate-200` for headings/values, `bg-slate-100` for subtext/bars/rows) rather than generic "Loading..." text. Reuse `SkeletonMetric`, `SkeletonRow`, `LoadingRows` from `ui.jsx` where appropriate.

### 15. Empty States and Error States
- **Empty State:** Centered vertically (`py-10`–`py-14`), `h-10 w-10` or `h-12 w-12` `rounded-full bg-slate-50 text-slate-400` icon badge, concise `text-sm font-medium text-slate-700` title, `text-xs text-slate-400` explanation.
- **Error State:** `rounded-xl border border-red-200 bg-red-50/90 p-4 sm:p-5`, error icon (`AlertCircle`), clear message, and a high-contrast `Retry` button (`rounded-lg bg-white border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100`).

---

## D. Layout and Spacing System

| Token | Value / Tailwind | Notes |
|---|---|---|
| Max Content Width | `max-w-7xl` (`1280px`), `mx-auto w-full` | Centered inside main area (`layout.js`) |
| Sidebar Width | `w-72` (`288px`) Admin · `w-64` (`256px`) Customer | Active at `lg` (`1024px+`) |
| Page Horizontal Padding | `px-4 sm:px-6 lg:px-8` | Responsive gutters |
| Page Vertical Padding | `py-5 lg:py-8` (Admin) · `py-6 lg:py-8` (User) | Top & bottom breathing room |
| Section Spacing | `space-y-6` or `mt-6` (`24px`) | Between major page blocks (Header → KPIs → Chart → Tables) |
| Grid Gaps | `gap-4` (`16px`) standard · `gap-3` (`12px`) dense 6-col grids | Consistent gutter across cards and split columns |
| Card Padding | `p-5` (`20px`) dashboard cards · `p-4` compact cards · `p-6` forms | Standard internal padding |
| Border Radius | `rounded-xl` (`12px`) cards/inputs/buttons · `rounded-2xl` (`16px`) topbar pills/modals/sidebar nav · `rounded-lg` (`8px`) compact controls · `rounded-full` badges/avatars | Consistent rounded hierarchy |
| Shadows | `shadow-sm` default cards/buttons · `shadow-md` card hover · `shadow-xl` dropdowns · `shadow-2xl` modals/sidebar | Subtle elevation scale |

### Responsive Breakpoints (Tailwind CSS v4 Defaults)
- **Mobile (`< 640px`):** 1-column grids, drawer sidebar (`translate-x-full` toggle), stacked page header actions, compact topbar without name text.
- **Small / Large Mobile (`sm: 640px+`):** 2-column KPI grids (`sm:grid-cols-2`), topbar user name & desktop deposit dropdown visible.
- **Tablet (`md: 768px+`):** 2–3 column grids, split chat layout (`admin-chat-layout`).
- **Desktop (`lg: 1024px+`):** Fixed left sidebar (`lg:pl-72`), 3–4 column KPI grids, 2-column table grids (`lg:grid-cols-2`).
- **Large Desktop (`xl: 1280px+`):** Full `max-w-7xl` breathing room, 4-column KPI rows where applicable.

---

## E. Responsive Design Rules

1. **Large Desktop (`≥ 1280px`):** Content caps at `max-w-7xl` centered with `px-8` gutters. Multi-card rows use 3 or 4 columns (`xl:grid-cols-4` / `lg:grid-cols-3`); dual tables sit side-by-side (`lg:grid-cols-2`).
2. **Standard Desktop (`1024px–1279px`):** Persistent `w-72` sidebar (`lg:pl-72`). Ensure no horizontal page overflow (`min-w-0` on flex children).
3. **Tablet (`768px–1023px`):** Sidebar collapses to slide-over drawer triggered by Topbar hamburger button. KPI grids adapt to 2 columns (`sm:grid-cols-2`), charts remain full-width, tables stack (`grid-cols-1`) or fit comfortably with `overflow-x-auto`.
4. **Mobile (`< 768px`):**
   - Single-column card stacking (`grid-cols-1`).
   - Topbar title truncates gracefully (`min-w-0 truncate`); action buttons stay `shrink-0` with `relative` positioning for badges.
   - Tables wrap inside `overflow-x-auto` so the viewport never scrolls horizontally as a whole.
   - Dropdowns constrain width with `max-w-[calc(100vw-2rem)]`.
   - Charts adjust label density or tick spacing cleanly without overlapping axis labels.

---

## F. Interaction and Animation Guidelines

- **Hover Effects:**
  - Cards: `transition-all duration-200 hover:border-slate-300 hover:shadow-md`.
  - Buttons: `transition-colors duration-150` (`hover:bg-primary-700`, `hover:bg-slate-50`).
  - Table Rows: `hover:bg-slate-50/70 transition-colors`.
  - Sidebar Links: `hover:bg-white/8 hover:text-white` (Admin) / `hover:bg-white/10` (User).
- **Active States:** Subtle scale or darker tone (`active:scale-[0.99]`), sidebar active pill with `secondary` background + tinted shadow.
- **Focus States:** Always preserve visible keyboard focus (`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary` or `focus:ring-2 focus:ring-primary/20 focus:border-primary`).
- **Transitions:** `150ms–200ms ease` for color/border/opacity; `300ms` for mobile sidebar drawer slide (`transition-transform duration-300`).
- **Loading Animations:** Tailwind `animate-spin` on `RefreshCw` / `Loader2` icons during active fetches; `animate-pulse` on skeleton placeholders.
- **Reduced Motion:** Respect `@media (prefers-reduced-motion: reduce)` (already configured in `app/globals.css` for chat and notice modal). Avoid distracting continuous animations on static KPI cards.

---

## G. Accessibility Guidelines

1. **Contrast Ratios:** Maintain WCAG AA (`≥ 4.5:1`) for body text (`text-slate-700`/`900` on `#FFFFFF`/`#F8F5F1`). Avoid placing light `text-slate-300` on white for essential data—use `text-slate-500` or `text-slate-400` only for non-critical metadata. Note: White text on `#F48E2B` works well for large/bold pills and icon badges, while `#B86A10` (`--secondary-700`) or `text-amber-700` should be used for small orange text on white backgrounds.
2. **Keyboard Navigation:** All dropdown triggers, refresh buttons, filter pills, and sidebar toggles must be native `<button>` or `<Link>` elements supporting `Tab`, `Enter`, `Space`, and `Escape` dismissal for popovers/modals.
3. **Visible Focus Indicators:** Never use `outline-none` without a replacement `focus-visible:ring-*` or `focus-visible:outline-*`.
4. **Accessible Labels:** Icon-only buttons (sidebar toggle, close drawer, deposit bell, notification bell, clear search) must include descriptive `aria-label`, and expandable controls must set `aria-expanded` and `aria-controls`.
5. **Readable Text Sizes:** Keep primary UI text at `13px–14px` (`text-sm` / `text-[13px]`), minimum `11px–12px` for badges, timestamps, and chart axis ticks.

---

## H. Implementation Rules

1. **Reuse Existing Components First:**
   - Notifications: `app/Component/Notifications/NotificationBell.jsx`
   - Pagination: `app/Component/Pagination.jsx`
   - Date Formatting: `lib/dateFormat.js` (`formatDate`, `formatDateTime`, `formatMonthYear`, etc.)
   - Advertising Primitives: `app/Component/Advertising/ui.jsx` (`Card`, `MetricCard`, `StatusPill`, `EmptyState`, `ErrorState`, `Skeleton*`, `Toggle`, `Select`) and `controls.jsx` (`DateRangeControl`, `RefreshButton`, `AccountSelector`)
   - Permissions: `lib/permissions.js` (`hasPermission`, `canAccessAdminPath`, `getAllowedRoutes`)
   - Settings / Brand Colors: `app/Component/Settings/SettingsProvider.jsx` (`useSettings`)
2. **Prefer Installed Libraries:**
   - Icons: `lucide-react`
   - Charts: `recharts`
   - Modals / Toasts: `sweetalert2` (for confirmation/status alerts) or React modal shells
   - Animations: Tailwind transitions + `framer-motion` (sparingly)
   - Server state (when query caching is needed): `@tanstack/react-query`
   - **Do NOT install** extra UI kits (MUI, Chakra, shadcn CLI dependencies, Bootstrap, etc.).
3. **Maintain Brand Consistency:** Never hardcode off-brand primary/accent hexes. Always derive primary/secondary accents from `useSettings()` or CSS variables (`--primary`, `--secondary`).
4. **Separate UI from Business Logic:**
   - Never alter API response shapes, MongoDB aggregations, permission checks (`hasPermission`), SSE event handling, financial math, or Meta API calls during UI polish tasks.
   - Scope layout/shell changes carefully when modifying only one page (e.g., pass route-scoped props or CSS classes from `layout.js` if enhancing shared shell components for a single route).
5. **Cross-Panel Consistency:** Admin and Customer portals share the same brand tokens (`#135B9A`, `#F48E2B`), border radius scale (`rounded-xl` / `rounded-2xl`), slate typography scale, semantic badge colors, `DD/MM/YYYY` date format, and USD formatting rules.

---

## I. Admin Dashboard Design Reference (`/admin`)

> **Target Route:** `http://localhost:3000/admin`  
> **Primary Files:** `app/(admin)/admin/page.jsx`, `app/(admin)/admin/layout.js`, `app/(admin)/admin/components/Sidebar.jsx`, `app/(admin)/admin/components/Topbar.jsx`  
> **Data Source:** `GET /api/admin/dashboard-summary` (single aggregated endpoint returning `summary`, `monthly` 12-month series, `topLifetime`, and `topLastMonth`).

### 1. Layout Structure
- **Shell:** Fixed left `w-72` dark-navy sidebar (`#101828` → `#0F172A` → `#111827`) + sticky frosted topbar (`bg-white/90 backdrop-blur-xl border-[#E5DED6]`) + `#F8F5F1` canvas with `max-w-7xl` centered content (`px-4 py-5 sm:px-6 lg:px-8 lg:py-8`).
- **Scoped Shell Enhancements (`/admin` only):** `layout.js` passes `isOverview={pathname === "/admin" || pathname === "/admin/"}` to `DashboardSidebar` and `DashboardTopbar` so overview-specific visual polish (refined sidebar header/switcher spacing, subtle scrollbar, mobile deposit badge positioning fix, cleaner topbar badge/control polish) applies cleanly on `/admin` without altering other `/admin/*` pages.

### 2. Sidebar & Header Appearance
- **Sidebar (`/admin`):** Clean logo header, balanced Portal/ERP segmented switcher using official `secondary` (`#F48E2B`) for the active segment, grouped navigation section with crisp `rounded-xl` active pills, icon badges, and live unread counters.
- **Topbar (`/admin`):** Responsive left trigger + `"Dashboard"` eyebrow (`text-secondary`) + `"{siteName} Control Center"` title; right-aligned Deposit Requests alert dropdown, NotificationBell, and Account profile menu.

### 3. Content Hierarchy on `/admin`
Rather than a flat, undifferentiated wall of 15 identical orange cards, `/admin` organizes its real-time metrics into four clear visual tiers (all strictly gated by the same `hasPermission` checks):

1. **Page Header Bar:**
   - Title (`Dashboard Overview`), subtitle (`Real-time platform statistics and metrics`), live status indicator / last-refreshed timestamp (`Last updated` using `formatTime`), and a polished `Refresh` button.
2. **Platform & Operations KPIs (Section 1):**
   - Groups core operational metrics (`Total Clients`, `Total Ad Accounts`, `Active Ad Accounts`, `Disabled Ad Accounts`, `Total Meta Balance`, `Approved Deposit Amount`, `Payment Methods`, `Open Tickets`) into compact, responsive cards (`grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4`) with compact mobile sizing (`p-3 sm:p-4 lg:p-5`, `h-7 w-7 sm:h-9 sm:w-9` icons, `text-base sm:text-xl lg:text-2xl` values) and semantic icon tints (brand primary blue, emerald for active/deposits, red for disabled, brand secondary orange for Meta/clients, blue for tickets).
3. **Top-Up Revenue & Role Breakdown (Section 2):**
   - **Period & Lifetime Highlights (`grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-4`):** `Lifetime Top-Up Amount` (`col-span-2 md:col-span-1` on mobile, featured accent top bar + transaction count), `Current Month's Top-Up` (with real month-over-month % trend badge computed from `currentMonthTopUp` vs `lastMonthTopUp`), and `Last Month's Top-Up`.
   - **Role Attribution Strip (`grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4`):** `By Client`, `By Admin`, `By Key Manager`, and `By Account Manager`, each displaying formatted USD value, percentage share, and a sleek proportional progress bar (`width: ${pct}%`).
4. **Top-Up Trend Chart (Section 3):**
   - Powered by `recharts` (`ResponsiveContainer` + `BarChart`) with responsive height (`h-[220px] sm:h-[280px] lg:h-[300px]`), brand `#F48E2B` rounded-top bars, horizontal gridlines, clean `$k`/`$M` Y-axis ticks, `MM/YY` X-axis labels, interactive hover/touch tooltip (showing month, transaction count, and exact USD total), plus summary footer stats (`12-Mo Total`, `Monthly Avg`, `Peak`).
5. **Top 30 Ad Accounts Leaderboards (Section 4):**
   - Equal-height comparison grid (`grid-cols-1 xl:grid-cols-2 auto-rows-fr gap-4 sm:gap-6 items-stretch`) for **Lifetime Top 30 Accounts** and **Top 30 Ad Accounts (Last Month)**.
   - Both cards use `h-full flex flex-col`, uniform header minimum height (`sm:min-h-[84px]`), `flex-1` table body, and a bottom-pinned (`mt-auto`) pagination bar (`10` accounts per page, `Prev` / page buttons `1..N` / `Next` + `Showing X–Y of Z`), ensuring identical card heights and aligned footers across mobile, tablet, and desktop screen sizes.
   - Each card also includes a live search filter input (preserving true rank `#1–#30` and resetting to page 1 on search), rank medals (`1`, `2`, `3`) for top performers, monospace Account ID, transaction count (`row.count` from API), and right-aligned `tabular-nums` emerald USD amount.

### 4. States & Responsiveness
- **Loading:** Structural skeletons mirroring the compact 2-column mobile KPIs, highlight cards, bar chart bars, and equal-height leaderboard rows.
- **Error:** High-contrast alert card with `AlertCircle` icon, error message, and `Retry` button.
- **Empty / No-Permission:** Clean empty cards with `Inbox` / `ShieldAlert` icons and clear helper copy.
- **Breakpoints:** Compact 2-column KPIs on mobile (`<768px`), 3-column on tablet (`md`), 4-column on desktop (`lg`/`xl`); equal-height stacked leaderboards (`auto-rows-fr`) below `xl` and equal-height side-by-side leaderboards at `xl+`, with `overflow-x-auto` table wrappers to prevent page-level horizontal overflow.
