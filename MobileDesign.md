# Responsive Design Reference: Admin Overview and User Ad Accounts

This document records responsive design patterns implemented in the admin overview and the user ad-account page. It is intended as a practical reference when applying the same layout approach to other pages.

## Evidence and scope

Both dashboards require an authenticated user. During analysis, opening `http://localhost:3000/admin` without a staff session and `http://localhost:3000/user-dashboard/ad-account` without a user session redirected to `/` and displayed the sign-in page. Neither authenticated page could be visually inspected in the browser. The details below are verified from source and describe the implemented classes and intended behavior; they are not claims that every authenticated visual state was rendered and checked.

Primary source files:

- [`app/(admin)/admin/layout.js`](app/(admin)/admin/layout.js) — page shell, content gutters, and authentication gate.
- [`app/(admin)/admin/page.jsx`](app/(admin)/admin/page.jsx) — overview cards, chart, loading skeletons, and leaderboards.
- [`app/(admin)/admin/components/Sidebar.jsx`](app/(admin)/admin/components/Sidebar.jsx) — responsive navigation drawer and desktop sidebar.
- [`app/(admin)/admin/components/Topbar.jsx`](app/(admin)/admin/components/Topbar.jsx) — sticky header and compact mobile controls.
- [`app/user-dashboard/ad-account/page.jsx`](app/user-dashboard/ad-account/page.jsx) — user ad-account page and summary cards.
- [`app/user-dashboard/ad-account/AdAccountTable.jsx`](app/user-dashboard/ad-account/AdAccountTable.jsx) — mobile account cards, desktop/tablet table, toolbar, and pagination.
- [`app/globals.css`](app/globals.css) — global theme and shared non-overview styles.

## Responsive model and breakpoints

The implementation uses Tailwind CSS utility classes with its default mobile-first breakpoints:

| Prefix | Starts at | Role in this page |
|---|---:|---|
| no prefix | all widths, including narrow phones | Compact two-column KPI grids, drawer navigation, small card spacing and type |
| `sm:` | 640px | Wider gutters, larger card padding/type, more generous gaps, expanded header details |
| `md:` | 768px | KPI grids gain a third column; the featured top-up KPI stops spanning both columns |
| `lg:` | 1024px | Fixed sidebar is revealed; content offsets for the sidebar; KPI grid gains its fourth column |
| `xl:` | 1280px | Role KPIs become four columns; leaderboard cards sit side by side |

These are mobile-first overrides: the unprefixed utility is the narrow-screen default, and each prefixed utility replaces or augments it at that minimum width. A “tablet” width does not automatically mean desktop navigation: the sidebar remains a drawer below 1024px.

## Shell, page width, and spacing

### Main shell

- The page background is warm off-white (`#F8F5F1`) with dark slate text. Overview cards and table/chart surfaces are white, generally with subtle slate or warm-beige borders and restrained shadows.
- The main content is full width up to `max-w-7xl` (80rem / 1280px), centered with `mx-auto`. It does not stretch indefinitely on wide displays.
- The content wrapper uses `px-4 py-5` by default (16px horizontal, 20px vertical); at `sm` it uses `px-6` (24px horizontal); at `lg` it uses `px-8 py-8` (32px horizontal and vertical).
- At `lg` and above, the page column has `lg:pl-72` to reserve the 18rem (288px) sidebar rail. Below `lg`, there is no sidebar offset; the drawer overlays the page.
- The topbar uses the same horizontal gutter progression (`px-4 sm:px-6 lg:px-8`) and a stable `py-3` (12px) vertical padding.

### Vertical rhythm

- The overview's page sections use `space-y-5 sm:space-y-6`: 20px between the page header and main content on phones, then 24px from `sm`.
- Loaded dashboard content uses `space-y-6 sm:space-y-8`: 24px between major blocks on narrow screens, then 32px from `sm`.
- Section headings use a smaller bottom margin (`mb-2.5 sm:mb-3.5`, 10px to 14px).
- KPI grids use `gap-2.5 sm:gap-4` (10px to 16px). The second row of role cards uses `mt-2.5 sm:mt-4`.
- Leaderboards use `gap-4 sm:gap-6` (16px to 24px).

Use the same mobile-first rhythm when porting a page: tight, still-readable spacing on phones, with more breathing room as width becomes available. Avoid adding arbitrary per-card spacing where the page-level grid gap already defines the rhythm.

## Navigation and header behavior

### Sidebar

- The sidebar is a fixed 18rem-wide (`w-72`) dark rail with a vertical gradient, border, and shadow.
- Below 1024px, it starts translated off-canvas (`-translate-x-full`). The header menu button opens it by switching to `translate-x-0`; a fixed, translucent dark overlay appears behind it. The overlay is `lg:hidden`, so it is only part of the small/tablet drawer interaction.
- The drawer occupies the viewport's left edge and full available height. Its width remains fixed rather than shrinking with a narrow phone.
- At 1024px and up, `lg:translate-x-0` keeps the rail visible and the shell's `lg:pl-72` prevents it from covering the page content.
- The navigation list uses `overflow-y-auto`, allowing long menus and expanded groups to scroll inside the rail rather than extending the page.
- Navigation groups expand/collapse in place. On links within expandable groups, selecting a destination closes the drawer when `window.innerWidth < 1024`.
- The close control is hidden at `lg` and below that breakpoint is available inside the drawer. The topbar's menu button is the reverse: it is `lg:hidden`.
- On the overview route, sidebar navigation rows are slightly more compact than on other admin routes (for example `px-3.5 py-2.5` rather than `px-4 py-3`); icons similarly use 32px rather than 36px. Preserve this distinction if reproducing the overview's denser nav treatment.

### Sticky topbar

- The topbar remains at the top (`sticky top-0 z-20`) with a translucent white background and backdrop blur. The overview variant adds a very subtle shadow.
- Its row is a flex layout with `justify-between`, `gap-3`, and minimum-width protections (`min-w-0` on the title group, `shrink-0` on controls).
- The hamburger is a 44px square (`h-11 w-11`) and only appears below `lg`. It toggles the sidebar.
- The small “Dashboard” eyebrow remains compact; the title is 18px by default and 20px at `sm`. Both truncate instead of forcing the controls off-screen.
- Deposit controls deliberately change between narrow and wider layouts: below `sm`, an icon-only button takes the user directly to deposits; at `sm` and wider, the icon opens a dropdown list. The mobile version does not try to fit the full dropdown trigger/menu into the header.
- The profile/account button keeps its avatar and chevron visible at all widths, but hides the name and role labels below `sm`. The account dropdown remains anchored to the button and is width-limited against the viewport.
- Notification controls stay in the header. The right-side group is non-shrinking, so the title gets the remaining width and truncates when necessary.

This header pattern prioritizes navigation and essential icon controls on mobile, while revealing secondary identity text and richer dropdown behavior only when there is room.

## Overview content: cards, grids, and typography

### Overview heading and actions

- The page heading row uses `flex-wrap` and a responsive gap (`gap-3 sm:gap-4`), so the Refresh action can move to another line instead of squeezing the title.
- The heading is 20px on narrow screens and 24px from `sm` (`text-xl sm:text-2xl`). Its supporting text is 12px then 14px (`text-xs sm:text-sm`).
- The “Live” state badge remains compact (10px then 11px) and does not scale like a main heading.
- The “Updated” timestamp is hidden below `sm`; Refresh remains available. Its button increases horizontal/vertical padding at `sm`, while staying content-sized rather than full-width.
- Error banners are wrapping flex rows. Their message is allowed to shrink/wrap and the Retry action can move to the next line.

### KPI summary cards

The main platform/operations grid uses:

```jsx
<div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
```

Consequently, cards stay in two columns on phones instead of becoming one long column; at 768px they use three columns; at 1024px they use four. The count of items determines how many rows are created.

The reusable `SummaryCard` pattern:

- Uses `p-3 sm:p-4 lg:p-5` (12 / 16 / 20px padding).
- Uses `rounded-xl sm:rounded-2xl` (12px / 16px radius), a thin border, and a subtle shadow.
- Scales its icon container from 28px to 36px to 40px (`h-7 w-7 sm:h-9 sm:w-9 lg:h-10 lg:w-10`).
- Scales labels from 11px to 13px to 14px (`text-[11px] sm:text-[13px] lg:text-sm`).
- Scales KPI values from 16px to 20px to 24px (`text-base sm:text-xl lg:text-2xl`).
- Uses `tabular-nums` for numeric alignment and `break-words` for long values. Secondary text uses `truncate`, so a long sublabel does not make cards unexpectedly tall.
- Uses `min-w-0`, `shrink-0`, and flex gaps around icon/label/trend elements to keep the value and badge from forcing an excessive minimum card width.
- Keeps the trend badge small and non-shrinking. Featured cards are marked by a narrow accent strip at the top rather than a larger layout footprint.

The `RoleBreakdownCard` follows the same padding/radius progression. Its icon grows from 28px to 32px; label/value sizes also step up at `sm` and `lg`. The label is clamped to two lines (`line-clamp-2`), and the percentage is a small non-shrinking pill. A slim progress bar sits below the amount.

### Top-up KPI layout

- The three top-up summary cards use two columns by default and three columns at `md`.
- The featured lifetime total is `col-span-2 md:col-span-1`: it occupies a full row across the two mobile columns, then becomes one card in the three-column tablet/desktop grid.
- Role attribution cards use two columns through `lg`, then four at `xl` (`grid-cols-2 xl:grid-cols-4`). This retains readable mobile card widths while using wide monitors efficiently.
- These are deliberate grid-span changes, not card resizing based on content. Cards fill their grid tracks and expand vertically only as their content wraps.

## Chart and leaderboard behavior

### Top-up chart

- The chart card remains a single full-width section at all breakpoints.
- Its surface padding is `p-4 sm:p-6` (16px to 24px); its corner radius grows from 12px to 16px.
- The heading and “Rolling last 12 months” badge live in a wrapping flex row, with the title/subtitle allowed to use available width.
- The chart container is full width and changes height by breakpoint: 220px by default, 280px at `sm`, 300px at `lg`. `ResponsiveContainer` is set to width/height 100%, with `minWidth={0}` to let the chart contract inside a flex/grid parent.
- Chart labels stay small (10px); the graph is not replaced by a separate mobile visualization.
- The legend and summary metrics below it wrap. Their gaps tighten at mobile sizes and increase at `sm`; numeric summaries use `tabular-nums`.

### Leaderboard cards and tables

- The leaderboard section is a one-column stack below `xl`; at 1280px it becomes two equal-width columns (`grid-cols-1 xl:grid-cols-2`). `auto-rows-fr items-stretch` keeps the paired cards aligned to equal row height on wide screens.
- Each card header stacks vertically on narrow screens and changes to a horizontal, aligned layout at `sm` (`flex-col sm:flex-row`). Search is full width on mobile and becomes a fixed 12rem-wide control at `sm`.
- The table stays a table; it is not transformed into cards on a phone. It lives inside `overflow-x-auto`, making the table region—not the entire page—the horizontal scrolling surface if its columns cannot fit.
- Table text is 12px by default and 14px at `sm`. Cell padding similarly grows at `sm`.
- Header and numeric cells use `whitespace-nowrap` where preserving a compact column is more useful than wrapping. The account-name cell has a 150px minimum at narrow widths, increasing to 180px at `sm`; account names can break across words.
- Pagination footer uses `flex-wrap` and gaps. “Prev” and “Next” text labels are hidden below `sm`, leaving the directional icons and compact page-number controls to save horizontal space.
- The table card's loading and empty states stay inside the card body. Empty states use centered text and padding rather than stretching into a separate full-page screen.

When adapting another data-heavy page, preserve this contract: let the page remain within the viewport, and put necessary horizontal scrolling around the table itself. Do not remove nowrap rules without checking whether long dates, IDs, or currency values then make rows too tall.

### User ad-account list: compact mobile cards, full table at `md`

The user account list uses a different pattern from the admin overview leaderboard. It does **not** squeeze the wide desktop table down to phone width. It renders two responsive versions over the same filtered, sorted, paginated account data:

```jsx
{/* Mobile Compact Card View (< md) */}
<div className="md:hidden divide-y divide-slate-100">
  {pageRows.map((account) => /* compact account card */)}
</div>

{/* Tablet & Desktop Table View (md+) */}
<div className="hidden md:block overflow-x-auto">
  <table className="w-full min-w-[900px]">{/* configurable columns */}</table>
</div>
```

- Below 768px, only the mobile card list is rendered. Each account becomes a compact, divided row (`p-3.5 space-y-2.5`) with no forced table-wide horizontal scroll.
- Each card keeps the account name and ID together at the top. The name truncates to protect the action area; the numeric ID remains visible in a small monospace face and has a copy button. Top up and the overflow action stay on the same row and are protected with `shrink-0`.
- A light inset summary strip (`grid grid-cols-3`, 11px text, compact horizontal/vertical padding) presents Remaining, current-month Spent, and Status in three labeled cells. The status cell is right-aligned; currency figures use `tabular-nums`.
- A final compact row combines the budget-used progress bar and “percent of cap” caption with the health label. `min-w-0` allows the bar area to contract while `shrink-0` keeps health visible.
- At 768px and wider, the cards are hidden and the actual semantic table appears. The table retains a 900px minimum width; on narrower tablet viewports the `overflow-x-auto` wrapper contains horizontal scrolling, keeping the page itself from needing to become 900px wide.
- Table columns are user-configurable: several optional columns start hidden, while the account and actions columns are locked. The mobile card is a curated summary, not a one-to-one rendering of every configurable desktop column. In the current implementation, the card includes name/ID, top-up/actions, remaining balance, current-month spend, status, budget usage, and health; fields such as account code, lifetime/previous-month spend, billing, and last-top-up are not all represented there.
- Filtering, search, pagination, and account action callbacks are driven by shared component state/data. The mobile and desktop render modes therefore operate on the same page of accounts. The mobile card layout itself is fixed; changing table column visibility or density does not automatically add/remove mobile card fields or alter its card padding.
- The toolbar also compacts: status tabs stretch across the available width on phones; search is full width below `sm`; Filters, Columns, and Refresh labels hide below `sm` while their icon buttons remain; the request-account action is pushed to the right on the narrow layout. At `lg`, the toolbar changes to a horizontal outer arrangement.
- Pagination is outside both render modes and remains shared. Its footer wraps; Prev/Next text is hidden below `sm`, while icon buttons retain accessible labels.

This explains the “small but readable” effect: the mobile version is a deliberately designed summary card with labels and grouped values, not a desktop table whose font and columns have merely been shrunk. If another page must make **every** desktop field available on mobile, do not assume this pattern already provides full parity. Add a compact expansion/detail disclosure or another explicit route to the omitted fields, and test that each value remains discoverable without forcing all columns into a narrow row.

Example skeleton for reproducing the same responsive strategy:

```jsx
<div className="rounded-xl border border-slate-200 bg-white">
  <div className="md:hidden divide-y divide-slate-100">
    {rows.map((row) => (
      <article key={row.id} className="space-y-2.5 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">{/* truncate name; keep ID and copy action */}</div>
          <div className="flex shrink-0 items-center gap-1">{/* primary + overflow actions */}</div>
        </div>
        <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
          {/* Short, explicitly labelled key metrics */}
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">{/* progress + compact caption */}</div>
          <span className="shrink-0">{/* status/health */}</span>
        </div>
      </article>
    ))}
  </div>
  <div className="hidden overflow-x-auto md:block">
    <table className="w-full min-w-[900px]">{/* full desktop column set */}</table>
  </div>
</div>
```

When adapting it, decide which fields are the phone “at-a-glance” set, label every compact number, keep the full table reachable at wider sizes, and choose a mobile detail affordance if the card omits fields users still need.

## Loading and empty states

- The initial overview skeleton mirrors the live page's responsive structure: it uses the same two/three/four-column KPI grid, the featured KPI span change, responsive card padding/radius, a chart placeholder with a taller `sm` height, and the same one/two-column leaderboard breakpoint.
- The loaded content remains in place during a refresh and is dimmed (`opacity-75`) rather than being replaced wholesale.
- The no-metrics state is a centered card. It grows from `p-8` to `sm:p-10` while keeping its icon, heading, and explanation centered.
- Error state is an inline wrapping banner with a Retry action; it does not rely on color alone because the message and action text are explicit.

When adding a state to a responsive page, mirror the actual content's responsive grid and approximate spacing in its skeleton; otherwise loading can cause a large layout shift.

## Visual consistency and usability patterns

- **A stable surface hierarchy:** warm neutral page background, white content cards, light borders, dark slate text, and a restrained orange/blue accent. Use the existing theme colors where appropriate rather than inventing unrelated colors.
- **Scale changes are purposeful:** most card and text dimensions step at `sm` and, for headline KPI values, at `lg`; small annotation text remains small. Prefer these established tiers over adding a one-off breakpoint for each element.
- **Content can shrink safely:** `min-w-0`, `shrink-0`, truncation, word wrapping, and flex wrapping are used intentionally to keep labels from colliding with fixed-size controls.
- **Numbers remain readable:** KPI and financial values use tabular numerals; long amounts can wrap rather than causing horizontal overflow.
- **Actions remain reachable:** Refresh is present on mobile; the sidebar has a dedicated menu trigger; important header controls are icon-sized buttons; secondary text is hidden before essential controls.
- **The content column is bounded:** `max-w-7xl` preserves readable composition on very wide screens, while the sidebar offset is accounted for outside the max-width content wrapper.
- **Compact mobile does not mean tiny controls:** the topbar icon controls are 44px square. Keep icon-only controls labelled accessibly (`aria-label`) when reusing the pattern.

The global CSS declares the brand palette and Tailwind theme tokens in `app/globals.css`. Its additional media-query rules largely target chat and shared chat components; they are not the source of the overview's grid breakpoints. For overview layout, the responsive behavior is primarily expressed inline with Tailwind utilities in the page and shell components.

## Reusable implementation patterns

### Content shell

```jsx
<div className="min-h-screen lg:pl-72">
  <Topbar />
  <main className="px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
    <div className="mx-auto w-full max-w-7xl">{children}</div>
  </main>
</div>
```

Use the `lg:pl-72` offset only when the desktop sidebar is fixed and consumes 18rem. Keep the mobile drawer out of normal flow so the page remains full width when the drawer is closed.

### Responsive metric grid and card

```jsx
<div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
  <article className="rounded-xl sm:rounded-2xl border bg-white p-3 sm:p-4 lg:p-5">
    {/* Keep icons fixed; allow labels and values to shrink or wrap. */}
  </article>
</div>
```

For a featured card that should span a full mobile row but become a normal tablet card:

```jsx
<article className="col-span-2 md:col-span-1">{/* featured metric */}</article>
```

### Responsive data panel

```jsx
<section className="grid grid-cols-1 xl:grid-cols-2 auto-rows-fr items-stretch gap-4 sm:gap-6">
  {/* Each panel owns its own overflow behavior. */}
</section>
```

For tabular data, wrap only the table:

```jsx
<div className="overflow-x-auto">
  <table className="w-full text-xs sm:text-sm">{/* columns */}</table>
</div>
```

## Verification checklist for future pages

Use an authenticated session appropriate to the route (staff for `/admin`, client/user for `/user-dashboard/ad-account`), because unauthenticated requests redirect away from the dashboard. Check at least these widths:

1. **390px:** for the admin shell, the drawer is initially closed, controls do not overlap, and KPI grids use two columns. For the user account list, mobile cards show the intended labelled summary fields and there is no page-level horizontal scroll.
2. **640px:** gutters and card typography/padding step up; topbar identity and deposit dropdown behavior switch to the wider variant.
3. **768px:** admin KPI grids gain their third column and the featured top-up card stops spanning; the user account list switches from compact cards to its wide table inside the horizontal-scroll wrapper.
4. **1024px:** sidebar becomes fixed and content gains its 288px offset; the primary KPI grid gains a fourth column; chart height increases.
5. **1280px:** role cards become four columns and leaderboard panels become a two-column pair.

Also test the drawer open/close interaction and navigation close-on-selection, long account names/IDs, large currency values, empty/loading states, and a narrow viewport with the table's horizontal scrollbar. Confirm the document width does not exceed the viewport; horizontal movement should be confined to a table wrapper when needed.