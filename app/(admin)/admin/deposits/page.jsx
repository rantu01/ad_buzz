"use client";

import { useEffect, useRef, useState } from "react";
import { useAdmin } from "../components/AdminProvider";
import { useDepositAlerts } from "../components/DepositAlertProvider";
import { useSettings } from "@/app/Component/Settings/SettingsProvider";
import { hasPermission } from "@/lib/permissions";
import { adminFetch } from "@/lib/adminFetch";
import Swal from "sweetalert2";
import Pagination from "@/app/Component/Pagination";
import { formatDate, formatDateTime, formatTime } from "@/lib/dateFormat";
import { HighlightedName, HighlightedGroupNo } from "@/app/Component/UserIdentity";
import {
  formatAmount,
  formatRate,
  getDepositDisplayAmounts,
  getUsdtRateFromSettings,
} from "@/lib/currency";
import {
  AlertCircle,
  BadgeCheck,
  Check,
  ChevronRight,
  CircleX,
  Copy,
  Eye,
  Hourglass,
  Inbox,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Wallet,
  X,
} from "lucide-react";

const ITEMS_PER_PAGE = 20;
// The page opens on the queue that needs attention first; the summary
// cards and tabs one click away from every other status.
const DEFAULT_FILTER = "pending";
// "New submission" marker: pending deposits younger than 24 hours.
const NEW_DEPOSIT_WINDOW_MS = 24 * 60 * 60 * 1000;

const STATUS_TABS = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

const SORT_LABELS = {
  newest: "Newest first",
  oldest: "Oldest first",
  amount_desc: "Amount: high to low",
  amount_asc: "Amount: low to high",
};

// ---------------------------------------------------------------------------
// Pure helpers (module scope — no hooks, no state)
// ---------------------------------------------------------------------------

function formatMoney(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 });
}

function timeAgo(input) {
  const t = new Date(input).getTime();
  if (!Number.isFinite(t)) return "";
  const diff = Math.max(0, Date.now() - t);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(t);
}

// Using only existing data (status + createdAt): a pending deposit from
// the last 24h is flagged as a new submission.
function isNewDeposit(dep) {
  if (dep?.status !== "pending") return false;
  const t = new Date(dep?.createdAt).getTime();
  return Number.isFinite(t) && Date.now() - t < NEW_DEPOSIT_WINDOW_MS;
}

// "<date>-input-value" -> ISO instants for the server-side range filter,
// computed in the admin's local timezone so "from/to" mean local days.
function toIsoDayStart(value) {
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function toIsoDayEnd(value) {
  const d = new Date(`${value}T23:59:59.999`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// ---------------------------------------------------------------------------
// Presentational components
// ---------------------------------------------------------------------------

const STATUS_STYLES = {
  pending: {
    badge: "bg-amber-100 text-amber-700 ring-amber-200",
    dot: "bg-amber-500 animate-pulse",
  },
  approved: {
    badge: "bg-emerald-100 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
  },
  rejected: {
    badge: "bg-red-100 text-red-700 ring-red-200",
    dot: "bg-red-500",
  },
};

function StatusBadge({ status }) {
  const tone = STATUS_STYLES[status] || { badge: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400" };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ring-1 ring-inset ${tone.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
      {status || "unknown"}
    </span>
  );
}

function NewBadge() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-blue-700">
      New
    </span>
  );
}

function GlobalBadge() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-sky-700">
      Global · USDT
    </span>
  );
}

const CARD_TONES = {
  primary: { chip: "bg-primary-100 text-primary-700", value: "text-slate-900" },
  amber: { chip: "bg-amber-100 text-amber-700", value: "text-amber-600" },
  emerald: { chip: "bg-emerald-100 text-emerald-600", value: "text-emerald-600" },
  red: { chip: "bg-red-100 text-red-600", value: "text-red-600" },
};

function SummaryCard({
  label,
  count,
  amountUSD,
  amountBDT,
  amountUSDT = 0,
  icon: Icon,
  tone = "primary",
  active = false,
  prominent = false,
  loading = false,
  hint = null,
  onClick,
}) {
  const t = CARD_TONES[tone] || CARD_TONES.primary;
  const ring = active
    ? prominent
      ? "border-amber-400 ring-2 ring-amber-300/60"
      : "border-primary ring-2 ring-primary/25"
    : prominent
      ? "border-amber-300/80 bg-gradient-to-br from-amber-50/70 via-white to-white ring-1 ring-amber-200/70"
      : "border-slate-200";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group w-full min-w-0 rounded-2xl border bg-white p-3.5 text-left shadow-sm transition-all duration-200 hover:border-slate-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:p-4 lg:p-5 ${ring}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">{label}</p>
          {loading ? (
            <div className="mt-2 h-7 w-14 animate-pulse rounded bg-slate-200" aria-hidden="true" />
          ) : (
            <p className={`mt-1.5 text-2xl font-bold tabular-nums tracking-tight sm:text-3xl ${t.value}`}>
              {Number(count || 0).toLocaleString()}
            </p>
          )}
        </div>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${t.chip}`} aria-hidden="true">
          <Icon size={18} />
        </span>
      </div>
      {loading ? (
        <div className="mt-2 h-4 w-24 animate-pulse rounded bg-slate-100" aria-hidden="true" />
      ) : (
        <>
          <p className="mt-1.5 text-sm font-semibold text-slate-700 tabular-nums">${formatMoney(amountUSD)}</p>
          <p className="text-[11px] tabular-nums text-slate-400">BDT {formatMoney(amountBDT)}</p>
          {Number(amountUSDT || 0) > 0 ? (
            <p className="text-[11px] tabular-nums text-slate-500">
              {formatAmount(amountUSDT)} USDT <span className="text-slate-400">Global</span>
            </p>
          ) : null}
        </>
      )}
      {hint ? <div className="mt-2">{hint}</div> : null}
    </button>
  );
}

function FilterChip({ label, onClear }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary-100 px-2.5 py-1 text-[11px] font-semibold text-primary-700">
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={onClear}
        aria-label={`Remove filter: ${label}`}
        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-primary-700/70 transition hover:bg-primary-200 hover:text-primary-700"
      >
        <X size={10} aria-hidden="true" />
      </button>
    </span>
  );
}

function DepositsSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading deposits">
      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4 lg:p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-2">
                <div className="h-3 w-20 animate-pulse rounded bg-slate-200" />
                <div className="h-7 w-14 animate-pulse rounded bg-slate-200" />
              </div>
              <div className="h-9 w-9 animate-pulse rounded-xl bg-slate-100" />
            </div>
            <div className="mt-2 h-4 w-24 animate-pulse rounded bg-slate-100" />
          </div>
        ))}
      </div>
      {/* Status tabs */}
      <div className="h-12 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
        <div className="h-full w-full animate-pulse rounded-xl bg-slate-100" />
      </div>
      {/* Filter bar */}
      <div className="h-20 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="h-10 w-full animate-pulse rounded-xl bg-slate-100" />
      </div>
      {/* List */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
          <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
        </div>
        <div className="hidden md:block">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-slate-100 px-4 py-3.5 last:border-b-0">
              <div className="h-9 w-24 animate-pulse rounded bg-slate-100" />
              <div className="h-9 w-40 animate-pulse rounded bg-slate-100" />
              <div className="h-9 w-28 animate-pulse rounded bg-slate-100" />
              <div className="h-9 flex-1 animate-pulse rounded bg-slate-100" />
            </div>
          ))}
        </div>
        <div className="divide-y divide-slate-100 md:hidden">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-2.5 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1.5">
                  <div className="h-4 w-32 animate-pulse rounded bg-slate-200" />
                  <div className="h-3 w-44 animate-pulse rounded bg-slate-100" />
                </div>
                <div className="h-6 w-20 animate-pulse rounded-full bg-slate-100" />
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 px-2.5 py-2">
                {Array.from({ length: 3 }).map((_, j) => (
                  <div key={j} className="h-8 animate-pulse rounded bg-slate-100" />
                ))}
              </div>
              <div className="h-9 w-full animate-pulse rounded-lg bg-slate-100" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function DetailField({ label, children, mono = false }) {
  const empty = children === undefined || children === null || children === "";
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd
        className={`mt-0.5 break-words text-[13px] text-slate-800 ${
          mono ? "font-mono text-xs text-slate-600" : ""
        }`}
      >
        {empty ? "—" : children}
      </dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function AdminDepositsPage() {
  const { profile } = useAdmin();
  const settings = useSettings();
  const usdtRate = getUsdtRateFromSettings(settings);
  const role = profile?.role || "customer";
  const canApprove = hasPermission(role, "approve_deposits");
  const canReject = hasPermission(role, "reject_deposits");

  // List state
  const [deposits, setDeposits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [lastUpdated, setLastUpdated] = useState(null);

  // Summary state
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [paymentOptions, setPaymentOptions] = useState([]);

  // Filters
  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState("newest");

  // Review state
  const [highlightId, setHighlightId] = useState(null);
  const [flashIds, setFlashIds] = useState(() => new Set());
  const [processingId, setProcessingId] = useState(null);

  // Details modal
  const [detailId, setDetailId] = useState(null);
  const [detailDeposit, setDetailDeposit] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  // Screenshot lightbox
  const [previewImg, setPreviewImg] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const { lastEventSeq } = useDepositAlerts();

  // Request deduplication: prevents duplicate in-flight fetches when
  // multiple effects trigger simultaneously (e.g., filter change + SSE).
  const inflightRef = useRef(null);
  const requestSeqRef = useRef(0);
  const detailSeqRef = useRef(0);
  // Latest deep-link consumer, so loaders declared earlier in this body can
  // trigger it without a use-before-declare cycle (assigned in an effect below).
  const consumeDeepLinkRef = useRef(null);
  // Ids already rendered at least once — used to flash only genuinely new
  // arrivals (never the entire first load).
  const seenIdsRef = useRef(new Set());
  const seenSeededRef = useRef(false);
  const flashTimerRef = useRef(null);
  const detailPanelRef = useRef(null);

  // -------------------------------------------------------------------------
  // Data loading
  // -------------------------------------------------------------------------

  const buildQuery = (targetPage) => {
    const params = new URLSearchParams();
    // "all" sends no status: every record, selected sort order.
    if (filter && filter !== "all") params.set("status", filter);
    if (search) params.set("search", search);
    if (paymentMethod) params.set("paymentMethod", paymentMethod);
    if (dateFrom) {
      const iso = toIsoDayStart(dateFrom);
      if (iso) params.set("dateFrom", iso);
    }
    if (dateTo) {
      const iso = toIsoDayEnd(dateTo);
      if (iso) params.set("dateTo", iso);
    }
    params.set("sort", sort);
    params.set("page", String(targetPage));
    params.set("limit", String(ITEMS_PER_PAGE));
    return params;
  };

  const trackSeenIds = (list, flashNew) => {
    const ids = list.map((d) => String(d._id)).filter(Boolean);
    if (flashNew && seenSeededRef.current) {
      const fresh = ids.filter((id) => !seenIdsRef.current.has(id));
      if (fresh.length > 0) {
        setFlashIds(new Set(fresh));
        if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = window.setTimeout(() => setFlashIds(new Set()), 2600);
      }
    }
    ids.forEach((id) => seenIdsRef.current.add(id));
    seenSeededRef.current = true;
  };

  const loadDeposits = async (targetPage = page, { background = false, flashNew = false } = {}) => {
    const params = buildQuery(targetPage);
    const key = params.toString();
    // Deduplicate concurrent requests for the same filter+page combo.
    if (inflightRef.current?.key === key) return inflightRef.current.promise;
    const requestSeq = ++requestSeqRef.current;
    if (background) setRefreshing(true);
    else setLoading(true);

    const promise = adminFetch(`/api/admin/deposits?${params}`).then((res) => res.json());
    inflightRef.current = { key, promise };

    try {
      const data = await promise;
      if (requestSeqRef.current !== requestSeq) return;
      if (!data || data.success === false) {
        throw new Error(data?.message || "Failed to load deposits.");
      }

      const list = Array.isArray(data.deposits) ? data.deposits : [];
      const serverPages = Math.max(1, Number(data.totalPages) || 1);

      // The current page may have shrunk (e.g. pending rows were approved
      // by another staff member): fall back to the last available page.
      if (list.length === 0 && targetPage > 1 && serverPages < targetPage) {
        setPage(serverPages);
        await loadDeposits(serverPages, { background, flashNew });
        return;
      }

      setDeposits(list);
      setTotal(typeof data.total === "number" ? data.total : list.length);
      setTotalPages(serverPages);
      setLastUpdated(new Date());
      setError("");
      trackSeenIds(list, flashNew);
      consumeDeepLinkRef.current?.();
    } catch (err) {
      if (requestSeqRef.current === requestSeq) {
        setError(err.message || "Failed to load deposits.");
      }
    } finally {
      if (inflightRef.current?.key === key) inflightRef.current = null;
      if (requestSeqRef.current === requestSeq) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  const loadStats = async () => {
    try {
      const res = await adminFetch("/api/admin/deposits/stats", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (data && data.success && data.stats) {
        setStats(data.stats);
        if (Array.isArray(data.paymentMethods)) setPaymentOptions(data.paymentMethods);
      }
    } catch {
      // Keep the last known summary; the next refresh/SSE event retries.
    } finally {
      setStatsLoading(false);
    }
  };

  // Reload list + summary together (used after failed actions / manual refresh).
  const reconcile = async () => {
    await Promise.allSettled([loadDeposits(page, { background: true }), loadStats()]);
  };

  // Debounce search so typing does not fire a request per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reload (and reset pagination) whenever a filter changes.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      loadDeposits(1);
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, search, paymentMethod, dateFrom, dateTo, sort]);

  // Live update: a new deposit or an approve/reject made anywhere
  // (user app, another staff member) refreshes the summary + current page,
  // flashing rows that were not on screen before.
  useEffect(() => {
    if (lastEventSeq === 0) return undefined;
    const timer = window.setTimeout(() => {
      loadDeposits(page, { background: true, flashNew: true });
      loadStats();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastEventSeq]);

  // Deep-link from a deposit notification (Topbar / notifications page).
  useEffect(() => {
    const boot = window.setTimeout(() => {
      loadStats();
      consumeDeepLinkRef.current?.();
    }, 0);
    return () => {
      window.clearTimeout(boot);
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  // Modal plumbing: Escape closes the top-most overlay, background scroll
  // is locked while any overlay is open.
  const closeDetail = () => {
    detailSeqRef.current += 1; // invalidate any in-flight fetch
    setDetailId(null);
    setDetailDeposit(null);
    setDetailLoading(false);
    setDetailError("");
  };

  const overlayOpen = Boolean(detailId || previewImg);
  useEffect(() => {
    if (!overlayOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (previewImg) setPreviewImg(null);
      else closeDetail();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayOpen, Boolean(previewImg)]);

  useEffect(() => {
    if (detailId && !detailLoading && !detailError) {
      detailPanelRef.current?.focus();
    }
  }, [detailId, detailLoading, detailError]);

  // -------------------------------------------------------------------------
  // Details modal
  // -------------------------------------------------------------------------

  const openDetailById = async (id) => {
    if (!id) return;
    const key = String(id);
    const seq = ++detailSeqRef.current;
    setDetailId(key);
    setDetailLoading(true);
    setDetailError("");
    setDetailDeposit(null);
    try {
      const res = await adminFetch(`/api/admin/deposits?id=${encodeURIComponent(key)}`);
      const data = await res.json().catch(() => ({}));
      if (detailSeqRef.current !== seq) return;
      if (!res.ok || !data.success || !data.deposit) {
        throw new Error(data.message || "Deposit not found.");
      }
      // The single-deposit payload has no customer name: reuse the name
      // already loaded for the list row when this deposit is visible.
      const listRow = deposits.find((d) => String(d._id) === key);
      setDetailDeposit({
        ...data.deposit,
        customerName: data.deposit.customerName ?? listRow?.customerName ?? null,
        screenshotAvailable: Boolean(data.deposit.screenshot),
        rejectionFileAvailable: Boolean(data.deposit.rejectionFile),
      });
    } catch (err) {
      if (detailSeqRef.current !== seq) return;
      setDetailError(err.message || "Failed to load deposit details.");
    } finally {
      if (detailSeqRef.current === seq) setDetailLoading(false);
    }
  };

  // Notification deep-link: consume the flag once, show every record
  // (latest first) so the referenced row is visible, and open its details.
  const consumeDeepLink = () => {
    let deep = null;
    try {
      deep = window.sessionStorage.getItem("ab_open_deposit");
      if (deep) window.sessionStorage.removeItem("ab_open_deposit");
    } catch {
      /* storage unavailable — plain navigation still works */
    }
    if (!deep) return;
    setHighlightId(deep);
    setFilter("all");
    setSearchInput("");
    setSearch("");
    setPaymentMethod("");
    setDateFrom("");
    setDateTo("");
    setSort("newest");
    setPage(1);
    loadDeposits(1);
    openDetailById(deep);
  };

  // Expose the current instance to loaders declared earlier in this body.
  useEffect(() => {
    consumeDeepLinkRef.current = consumeDeepLink;
  });

  // -------------------------------------------------------------------------
  // Screenshot / file preview
  // -------------------------------------------------------------------------

  const openDepositFile = async (deposit, field, label) => {
    setPreviewLoading(true);
    setPreviewImg({ src: null, label });
    try {
      const res = await adminFetch(`/api/admin/deposits?id=${encodeURIComponent(deposit._id)}`);
      const data = await res.json();
      if (!res.ok || !data.success || !data.deposit?.[field]) {
        throw new Error("The file is no longer available.");
      }
      setPreviewImg({ src: data.deposit[field], label });
    } catch (err) {
      setPreviewImg(null);
      await Swal.fire({ icon: "error", title: "Unable to load file", text: err.message });
    } finally {
      setPreviewLoading(false);
    }
  };

  const copyToClipboard = async (text, label) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: `${label} copied`, timer: 1400, showConfirmButton: false });
    } catch {
      Swal.fire({ toast: true, position: "top-end", icon: "error", title: `Could not copy ${label}`, timer: 1400, showConfirmButton: false });
    }
  };

  // -------------------------------------------------------------------------
  // Approve / reject (existing business logic and payloads preserved)
  // -------------------------------------------------------------------------

  const findDeposit = (id) => {
    const key = String(id);
    const inList = deposits.find((d) => String(d._id) === key);
    if (inList) return inList;
    if (detailDeposit && String(detailDeposit._id) === key) return detailDeposit;
    return null;
  };

  // Keep list state in sync after an action WITHOUT copying base64 file
  // payloads into row state (the list only tracks availability flags).
  const buildRowPatch = (updated, nextStatus) => {
    const patch = { status: nextStatus };
    if (updated) {
      if ("approvedAt" in updated) patch.approvedAt = updated.approvedAt;
      if ("rejectedAt" in updated) patch.rejectedAt = updated.rejectedAt;
      if ("rejectionReason" in updated) patch.rejectionReason = updated.rejectionReason ?? null;
      if ("approverUid" in updated) patch.approverUid = updated.approverUid ?? null;
      if ("updatedAt" in updated) patch.updatedAt = updated.updatedAt;
      patch.rejectionFileAvailable = Boolean(updated.rejectionFile);
    }
    return patch;
  };

  const applyStatusResult = (depositId, updated, nextStatus) => {
    const key = String(depositId);
    const inList = deposits.some((d) => String(d._id) === key);
    // In a status-filtered view a deposit that no longer matches the
    // filter leaves the list immediately (totals reconciled by the next
    // refresh/SSE event); otherwise patch the row in place.
    const willRemove = inList && filter !== "all" && filter !== nextStatus;
    if (willRemove) setTotal((t) => Math.max(0, t - 1));
    const patch = buildRowPatch(updated, nextStatus);
    setDeposits((prev) => {
      if (!prev.some((d) => String(d._id) === key)) return prev;
      if (willRemove) return prev.filter((d) => String(d._id) !== key);
      return prev.map((d) => (String(d._id) === key ? { ...d, ...patch } : d));
    });
    if (detailDeposit && String(detailDeposit._id) === key) {
      setDetailDeposit((prev) =>
        prev
          ? {
              ...prev,
              ...patch,
              rejectionFile: updated?.rejectionFile !== undefined ? updated.rejectionFile : prev.rejectionFile,
            }
          : prev
      );
    }
  };

  const guardAlreadyProcessed = async (depositId) => {
    const current = findDeposit(depositId);
    if (current?.status && current.status !== "pending") {
      await Swal.fire({
        icon: "info",
        title: "Already processed",
        text: `This deposit has already been ${current.status}.`,
        confirmButtonColor: "#135B9A",
      });
      await reconcile();
      return false;
    }
    return true;
  };

  const handleApprove = async (depositId) => {
    if (processingId) return;
    if (!(await guardAlreadyProcessed(depositId))) return;

    const confirmed = await Swal.fire({
      icon: "question",
      title: "Approve Deposit?",
      text: "User balance will be updated immediately.",
      showCancelButton: true,
      confirmButtonText: "Yes, approve",
      confirmButtonColor: "#135B9A",
    });
    if (!confirmed.isConfirmed) return;

    setProcessingId(depositId);
    try {
      const res = await adminFetch("/api/admin/deposits", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          depositId,
          status: "approved",
          approverUid: profile?.uid || "",
          approverRole: profile?.role,
          approverEmail: profile?.email,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) {
        await Swal.fire({ icon: "error", title: "Failed", text: result.message || "Could not approve this deposit." });
        await reconcile();
        return;
      }
      await Swal.fire({ icon: "success", title: "Approved", timer: 1200, showConfirmButton: false });
      applyStatusResult(depositId, result.deposit, "approved");
      loadStats();
    } catch (err) {
      await Swal.fire({ icon: "error", title: "Network error", text: err.message || "Could not reach the server." });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (depositId) => {
    if (processingId) return;
    if (!(await guardAlreadyProcessed(depositId))) return;

    const { value: result } = await Swal.fire({
      icon: "warning",
      title: "Reject Deposit",
      html: `
        <label style="display:block;text-align:left;font-size:13px;font-weight:500;color:#334155;margin-bottom:6px;">Reason for rejection *</label>
        <input id="swal-reject-reason" class="swal2-input" placeholder="Enter reason..." style="margin:0 0 12px;width:100%;" />
        <label style="display:block;text-align:left;font-size:13px;font-weight:500;color:#334155;margin-bottom:6px;">Supporting file (optional)</label>
        <input id="swal-reject-file" type="file" accept="image/*" class="swal2-file" style="margin:0;width:100%;" />
      `,
      showCancelButton: true,
      confirmButtonText: "Reject",
      confirmButtonColor: "#DC2626",
      focusConfirm: false,
      preConfirm: () => {
        const reason = document.getElementById("swal-reject-reason")?.value?.trim();
        if (!reason) {
          Swal.showValidationMessage("Please enter a reason for rejection.");
          return false;
        }
        const fileInput = document.getElementById("swal-reject-file");
        const file = fileInput?.files?.[0];
        if (!file) return { reason, rejectionFile: null };
        if (!file.type.startsWith("image/")) {
          Swal.showValidationMessage("Supporting file must be an image.");
          return false;
        }
        if (file.size > 5 * 1024 * 1024) {
          Swal.showValidationMessage("Supporting file must be under 5MB.");
          return false;
        }
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve({ reason, rejectionFile: reader.result });
          reader.onerror = () => reject(new Error("Failed to read file."));
          reader.readAsDataURL(file);
        });
      },
    });
    if (!result?.reason) return;

    setProcessingId(depositId);
    try {
      const res = await adminFetch("/api/admin/deposits", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ depositId, status: "rejected", rejectionReason: result.reason, rejectionFile: result.rejectionFile || null }),
      });
      const rejectData = await res.json().catch(() => ({}));
      if (!res.ok || !rejectData.success) {
        await Swal.fire({ icon: "error", title: "Failed", text: rejectData.message || "Could not reject this deposit." });
        await reconcile();
        return;
      }
      await Swal.fire({ icon: "success", title: "Rejected", timer: 1200, showConfirmButton: false });
      applyStatusResult(depositId, rejectData.deposit, "rejected");
      loadStats();
    } catch (err) {
      await Swal.fire({ icon: "error", title: "Network error", text: err.message || "Could not reach the server." });
    } finally {
      setProcessingId(null);
    }
  };

  // -------------------------------------------------------------------------
  // Shared row/card controls
  // -------------------------------------------------------------------------

  const approveButton = (dep) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        handleApprove(dep._id);
      }}
      disabled={processingId !== null}
      aria-label={`Approve deposit${dep.transactionRef ? ` ${dep.transactionRef}` : ""}`}
      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60 sm:text-xs"
    >
      {processingId === dep._id ? (
        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
      ) : (
        <Check size={13} aria-hidden="true" />
      )}
      {processingId === dep._id ? "Working…" : "Approve"}
    </button>
  );

  const rejectButton = (dep) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        handleReject(dep._id);
      }}
      disabled={processingId !== null}
      aria-label={`Reject deposit${dep.transactionRef ? ` ${dep.transactionRef}` : ""}`}
      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[11px] font-bold text-red-600 shadow-sm transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 sm:text-xs"
    >
      {processingId === dep._id ? (
        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
      ) : (
        <X size={13} aria-hidden="true" />
      )}
      {processingId === dep._id ? "Working…" : "Reject"}
    </button>
  );

  const detailsButton = (dep) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openDetailById(dep._id);
      }}
      aria-label="View deposit details"
      title="View details"
      className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <ChevronRight size={15} aria-hidden="true" />
    </button>
  );

  const screenshotButton = (dep, compact = false) =>
    dep.screenshotAvailable ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openDepositFile(dep, "screenshot", "Payment Screenshot");
        }}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-600 shadow-sm transition hover:border-primary hover:text-primary ${
          compact ? "min-h-[34px] px-2.5 py-1.5 text-[11px]" : "min-h-[32px] px-2.5 py-1 text-[11px]"
        }`}
      >
        <Eye size={12} aria-hidden="true" /> View
      </button>
    ) : (
      <span className="text-[11px] text-slate-400">—</span>
    );

  // -------------------------------------------------------------------------
  // Derived values
  // -------------------------------------------------------------------------

  const totalPagesSafe = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), totalPagesSafe);
  const rangeStart = total === 0 ? 0 : (safePage - 1) * ITEMS_PER_PAGE + 1;
  const rangeEnd = Math.min(safePage * ITEMS_PER_PAGE, total);
  const hasActiveFilters = Boolean(search || paymentMethod || dateFrom || dateTo || sort !== "newest");
  const isFirstLoad = loading && deposits.length === 0 && !error;
  const detailDisplay = detailDeposit ? getDepositDisplayAmounts(detailDeposit, usdtRate) : null;
  const detailIsGlobal = Boolean(detailDisplay?.isGlobal);

  const goToPage = (p) => {
    const next = Math.min(Math.max(1, p), totalPagesSafe);
    if (next === page) return;
    setPage(next);
    loadDeposits(next, { background: true });
  };

  const resetFilters = () => {
    setSearchInput("");
    setSearch("");
    setPaymentMethod("");
    setDateFrom("");
    setDateTo("");
    setSort("newest");
  };

  const handleRefresh = async () => {
    await Promise.allSettled([loadDeposits(page, { background: true }), loadStats()]);
  };

  const setStatusFilter = (key) => {
    setFilter(key);
    setHighlightId(null);
  };

  const pendingCount = stats?.pending?.count ?? 0;
  const summaryCards = [
    { key: "all", label: "Total Deposits", icon: Wallet, tone: "primary", data: stats?.total },
    { key: "pending", label: "Pending Deposits", icon: Hourglass, tone: "amber", data: stats?.pending, prominent: true },
    { key: "approved", label: "Approved Deposits", icon: BadgeCheck, tone: "emerald", data: stats?.approved },
    { key: "rejected", label: "Rejected Deposits", icon: CircleX, tone: "red", data: stats?.rejected },
  ];

  const pendingHint = statsLoading
    ? null
    : pendingCount > 0 ? (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-700 ring-1 ring-inset ring-amber-200">
          <Hourglass size={11} aria-hidden="true" /> Needs attention
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600">
          <Check size={12} aria-hidden="true" /> All caught up
        </span>
      );

  const filterLabel = filter === "all" ? "All deposits" : `${filter.charAt(0).toUpperCase()}${filter.slice(1)} deposits`;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Flash animation for deposits that arrive while the page is open. */}
      <style>{`
        @keyframes ab-deposit-flash {
          0% { background-color: rgba(19, 91, 154, 0.16); }
          100% { background-color: rgba(19, 91, 154, 0); }
        }
        .ab-deposit-flash { animation: ab-deposit-flash 2.4s ease-out 1; }
        @media (prefers-reduced-motion: reduce) {
          .ab-deposit-flash { animation: none; }
        }
      `}</style>

      {/* Page header */}
      <header className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-secondary">Verification</p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Deposit Verification</h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            Review new deposit submissions, then approve or reject them.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {lastUpdated ? (
            <span className="hidden items-center rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs tabular-nums text-slate-500 shadow-sm sm:inline-flex">
              Updated {formatTime(lastUpdated)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading || refreshing}
            aria-label="Refresh deposits"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 sm:px-4 sm:text-sm"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      {isFirstLoad ? (
        <DepositsSkeleton />
      ) : (
        <>
          {/* Summary cards — Pending is visually prominent. */}
          <section aria-label="Deposit summary" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {summaryCards.map((card) => (
              <SummaryCard
                key={card.key}
                label={card.label}
                icon={card.icon}
                tone={card.tone}
                prominent={card.prominent}
                active={filter === card.key}
                loading={statsLoading}
                count={card.data?.count ?? 0}
                amountUSD={card.data?.amountUSD ?? 0}
                amountBDT={card.data?.amountBDT ?? 0}
                amountUSDT={card.data?.amountUSDT ?? 0}
                hint={card.key === "pending" ? pendingHint : null}
                onClick={() => setStatusFilter(card.key)}
              />
            ))}
          </section>

          {/* Status tabs with live counts */}
          <div role="group" aria-label="Filter deposits by status" className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm sm:gap-2">
            {STATUS_TABS.map((tab) => {
              const active = filter === tab.key;
              const count = tab.key === "all" ? stats?.total?.count : stats?.[tab.key]?.count;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`flex min-h-[40px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-semibold transition-colors duration-150 sm:px-4 sm:text-sm ${
                    active
                      ? "bg-primary text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`min-w-[24px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : tab.key === "pending" && Number(count) > 0
                          ? "bg-amber-100 text-amber-700"
                          : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {statsLoading ? "…" : Number(count || 0).toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search, filters & sorting */}
          <section aria-label="Search and filters" className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="relative min-w-0 flex-1 sm:min-w-[240px]">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search by customer name, email, or transaction ID…"
                  aria-label="Search deposits"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => setSearchInput("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="grid w-full grid-cols-2 gap-2.5 sm:w-auto sm:grid-cols-2 lg:grid-cols-4">
                <label className="sr-only" htmlFor="dep-filter-method">
                  Payment method
                </label>
                <select
                  id="dep-filter-method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-primary focus:ring-2 focus:ring-primary/15"
                >
                  <option value="">All payment methods</option>
                  {paymentOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>

                <label className="sr-only" htmlFor="dep-filter-sort">
                  Sort order
                </label>
                <select
                  id="dep-filter-sort"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-primary focus:ring-2 focus:ring-primary/15"
                >
                  {Object.entries(SORT_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>

                <label className="sr-only" htmlFor="dep-filter-from">
                  Submitted from
                </label>
                <input
                  id="dep-filter-from"
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-primary focus:ring-2 focus:ring-primary/15"
                />

                <label className="sr-only" htmlFor="dep-filter-to">
                  Submitted to
                </label>
                <input
                  id="dep-filter-to"
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none transition hover:border-slate-300 focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              {hasActiveFilters ? (
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {search ? (
                    <FilterChip
                      label={`Search: “${search}”`}
                      onClear={() => {
                        setSearchInput("");
                        setSearch("");
                      }}
                    />
                  ) : null}
                  {paymentMethod ? (
                    <FilterChip label={`Method: ${paymentMethod}`} onClear={() => setPaymentMethod("")} />
                  ) : null}
                  {dateFrom || dateTo ? (
                    <FilterChip
                      label={`Dates: ${dateFrom ? formatDate(dateFrom) : "…"} – ${dateTo ? formatDate(dateTo) : "…"}`}
                      onClear={() => {
                        setDateFrom("");
                        setDateTo("");
                      }}
                    />
                  ) : null}
                  {sort !== "newest" ? (
                    <FilterChip label={`Sort: ${SORT_LABELS[sort]}`} onClear={() => setSort("newest")} />
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No filters applied — showing {SORT_LABELS[sort].toLowerCase()}.</p>
              )}
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <RotateCcw size={13} aria-hidden="true" /> Clear filters
                </button>
              ) : null}
            </div>
          </section>

          {/* Deposit list */}
          <section
            aria-label="Deposits"
            aria-busy={loading || refreshing}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 sm:text-base">{filterLabel}</h2>
                <p className="mt-0.5 text-xs tabular-nums text-slate-500">
                  {loading
                    ? "Loading…"
                    : total > 0
                      ? `Showing ${rangeStart}–${rangeEnd} of ${total.toLocaleString()} deposit${total === 1 ? "" : "s"}`
                      : "Nothing to show"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {loading || refreshing ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" /> Updating…
                  </span>
                ) : lastUpdated ? (
                  <span className="hidden text-xs tabular-nums text-slate-400 sm:inline">
                    Updated {formatTime(lastUpdated)}
                  </span>
                ) : null}
              </div>
            </header>

            {loading || refreshing ? (
              <div className="h-0.5 w-full animate-pulse bg-primary/70" aria-hidden="true" />
            ) : null}

            {error && deposits.length > 0 ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 border-b border-red-100 bg-red-50/80 px-4 py-2.5 text-xs text-red-700 sm:px-5"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                  <span className="break-words">{error}</span>
                </span>
                <button
                  type="button"
                  onClick={() => loadDeposits(page, { background: true })}
                  className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                >
                  Retry
                </button>
              </div>
            ) : null}

            {error && deposits.length === 0 && !loading ? (
              <div className="px-5 py-14 text-center" role="alert">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-500">
                  <AlertCircle size={22} aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold text-slate-800">We couldn&apos;t load deposits</p>
                <p className="mt-1 text-xs text-slate-500">{error}</p>
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    loadDeposits(page);
                  }}
                  className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                >
                  Try again
                </button>
              </div>
            ) : deposits.length === 0 ? (
              <div className="px-6 py-12 text-center sm:py-14">
                {filter === "pending" && !hasActiveFilters ? (
                  <>
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-500">
                      <Check size={24} aria-hidden="true" />
                    </span>
                    <h3 className="mt-3 text-sm font-semibold text-slate-800">You&apos;re all caught up</h3>
                    <p className="mt-1 text-xs text-slate-500">No deposit requests are waiting for review.</p>
                  </>
                ) : hasActiveFilters ? (
                  <>
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                      <Search size={22} aria-hidden="true" />
                    </span>
                    <h3 className="mt-3 text-sm font-semibold text-slate-800">No deposits match your filters</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Try a different search term, status, payment method, or date range.
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                    >
                      Clear filters
                    </button>
                  </>
                ) : (
                  <>
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                      <Inbox size={22} aria-hidden="true" />
                    </span>
                    <h3 className="mt-3 text-sm font-semibold text-slate-800">No deposits found</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      New customer deposit submissions will appear here automatically.
                    </p>
                  </>
                )}
              </div>
            ) : (
              <>
                {/* Mobile: responsive cards (< md) — every deposit field is visible without a table scroll. */}
                <div className="divide-y divide-slate-100 md:hidden">
                  {deposits.map((dep) => {
                    const pending = dep.status === "pending";
                    const recent = isNewDeposit(dep);
                    const flash = flashIds.has(String(dep._id));
                    const display = getDepositDisplayAmounts(dep, usdtRate);
                    const globalDeposit = display.isGlobal;
                    const customerLabel = dep.customerName || dep.email || dep.uid || "Unknown customer";
                    return (
                      <article
                        key={dep._id}
                        onClick={() => openDetailById(dep._id)}
                        className={`cursor-pointer space-y-2.5 p-3.5 transition-colors ${
                          pending ? "border-l-4 border-l-amber-400 bg-amber-50/40" : "border-l-4 border-l-transparent"
                        } ${flash ? "ab-deposit-flash" : ""}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <HighlightedName name={customerLabel} className="text-[13px] leading-5" />
                              {globalDeposit ? <GlobalBadge /> : null}
                              {recent ? <NewBadge /> : null}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500" title={dep.email || dep.uid || ""}>
                              {dep.email || dep.uid || "—"}
                            </p>
                            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] tabular-nums text-slate-400">
                              <span>{formatDate(dep.createdAt)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatTime(dep.createdAt)}</span>
                              {pending ? (
                                <span className="font-semibold text-amber-600">
                                  <span aria-hidden="true">·</span> {timeAgo(dep.createdAt)}
                                </span>
                              ) : null}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            <StatusBadge status={dep.status} />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50/80 px-2.5 py-2 text-[11px]">
                          <div className="min-w-0">
                            <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                              {globalDeposit ? "Amount (USDT)" : "Amount (BDT)"}
                            </span>
                            <span className="block truncate font-semibold tabular-nums text-slate-900">
                              {globalDeposit
                                ? `${formatAmount(display.amountUSDT)} USDT`
                                : dep.amountBDT
                                  ? formatMoney(dep.amountBDT)
                                  : "—"}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10px] uppercase tracking-wide text-slate-400">Credited (USD)</span>
                            <span className="block truncate font-semibold tabular-nums text-slate-700">
                              {globalDeposit
                                ? `$${formatAmount(display.usdAmount)}`
                                : `$${formatMoney(dep.creditedUSD || dep.amount)}`}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                              {globalDeposit ? "Wallet address" : "Account"}
                            </span>
                            <span className="block truncate text-slate-700" title={dep.account || ""}>
                              {dep.account || "—"}
                            </span>
                          </div>
                        </div>
                        {globalDeposit ? (
                          <p className="px-0.5 text-[10px] tabular-nums text-slate-500">
                            ≈ ${formatAmount(display.usdAmount)} USD · 1 USDT = {formatRate(display.usdtRate)} USD
                          </p>
                        ) : null}

                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50/80 px-2.5 py-2 text-[11px]">
                          <div className="min-w-0">
                            <span className="block text-[10px] uppercase tracking-wide text-slate-400">Payment Method</span>
                            <span className="block truncate font-medium text-slate-700" title={dep.paymentMethod || ""}>
                              {dep.paymentMethod || "—"}
                            </span>
                            {globalDeposit && dep.network ? (
                              <span className="block truncate text-[10px] text-slate-400" title={dep.network}>
                                Network: {dep.network}
                              </span>
                            ) : null}
                          </div>
                          <div className="min-w-0">
                            <span className="block text-[10px] uppercase tracking-wide text-slate-400">Transaction ID</span>
                            <span className="block truncate font-mono text-slate-700" title={dep.transactionRef || ""}>
                              {dep.transactionRef || "—"}
                            </span>
                          </div>
                        </div>

                        {dep.referenceId ? (
                          <p className="truncate font-mono text-[10px] text-slate-400" title={dep.referenceId}>
                            Reference ID: {dep.referenceId}
                          </p>
                        ) : null}

                        {dep.status === "rejected" && (dep.rejectionReason || dep.rejectionFileAvailable) ? (
                          <div className="rounded-xl border border-red-100 bg-red-50/60 px-2.5 py-2 text-[11px]">
                            <span className="block text-[10px] font-semibold uppercase tracking-wide text-red-400">
                              Rejection reason
                            </span>
                            <p className="mt-0.5 break-words text-slate-700">{dep.rejectionReason || "—"}</p>
                            {dep.rejectionFileAvailable ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openDepositFile(dep, "rejectionFile", "Rejection Supporting File");
                                }}
                                className="mt-1.5 inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-100"
                              >
                                <Eye size={12} aria-hidden="true" /> View file
                              </button>
                            ) : null}
                          </div>
                        ) : null}

                        {dep.status === "approved" && dep.approvedAt ? (
                          <p className="text-[11px] text-slate-400">Approved {formatDateTime(dep.approvedAt)}</p>
                        ) : null}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                          <div className="flex items-center gap-2">
                            {screenshotButton(dep, true)}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDetailById(dep._id);
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 shadow-sm transition hover:border-primary hover:text-primary"
                            >
                              Details <ChevronRight size={13} aria-hidden="true" />
                            </button>
                          </div>
                          {pending ? (
                            canApprove || canReject ? (
                              <div className="flex items-center gap-1.5">
                                {canApprove ? approveButton(dep) : null}
                                {canReject ? rejectButton(dep) : null}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">View only</span>
                            )
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Tablet & Desktop: semantic table inside a horizontal-scroll wrapper (md+). */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[1020px] border-collapse text-left">
                    <caption className="sr-only">Deposit requests and their review status</caption>
                    <thead className="border-b border-slate-200 bg-slate-50/90">
                      <tr>
                        {["Submitted", "Customer", "Amount", "Payment Method", "Transaction ID", "Status", "Proof", "Actions"].map(
                          (heading, i) => (
                            <th
                              key={heading}
                              scope="col"
                              className={`whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-600 ${
                                i === 7 ? "text-right" : ""
                              }`}
                            >
                              {heading}
                            </th>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {deposits.map((dep) => {
                        const pending = dep.status === "pending";
                        const recent = isNewDeposit(dep);
                        const highlighted = Boolean(highlightId) && String(dep._id) === String(highlightId);
                        const flash = flashIds.has(String(dep._id));
                        const display = getDepositDisplayAmounts(dep, usdtRate);
                        const globalDeposit = display.isGlobal;
                        const customerLabel = dep.customerName || dep.email || dep.uid || "Unknown customer";
                        const rowBg = highlighted
                          ? "bg-primary-100/60 hover:bg-primary-100/80"
                          : pending
                            ? "bg-amber-50/40 hover:bg-amber-50/70"
                            : "hover:bg-slate-50/70";
                        const firstCellBorder = highlighted
                          ? "border-l-primary"
                          : pending
                            ? "border-l-amber-400"
                            : "border-l-transparent";
                        return (
                          <tr
                            key={dep._id}
                            onClick={() => openDetailById(dep._id)}
                            className={`cursor-pointer transition-colors ${rowBg} ${flash ? "ab-deposit-flash" : ""}`}
                          >
                            <td className={`border-l-4 px-4 py-3 align-top ${firstCellBorder}`}>
                              <div className="whitespace-nowrap text-[13px] font-medium tabular-nums text-slate-700">
                                {formatDate(dep.createdAt)}
                              </div>
                              <div className="whitespace-nowrap text-[11px] tabular-nums text-slate-400">
                                {formatTime(dep.createdAt)}
                              </div>
                              {pending ? (
                                <div className="mt-0.5 whitespace-nowrap text-[11px] font-semibold text-amber-600">
                                  {timeAgo(dep.createdAt)}
                                </div>
                              ) : null}
                            </td>
                            <td className="px-4 py-3 align-top">
                              <div className="flex items-center gap-1.5">
                                <HighlightedName name={customerLabel} className="text-[13px] leading-5 max-w-[220px]" />
                                {globalDeposit ? <GlobalBadge /> : null}
                                {recent ? <NewBadge /> : null}
                              </div>
                              <div
                                className="mt-0.5 max-w-[210px] truncate text-[11px] text-slate-500"
                                title={dep.email || dep.uid || ""}
                              >
                                {dep.email || dep.uid || "—"}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 align-top">
                              {globalDeposit ? (
                                <>
                                  <div className="text-[13px] font-semibold tabular-nums text-slate-900">
                                    {formatAmount(display.amountUSDT)} USDT
                                  </div>
                                  <div className="text-[11px] tabular-nums text-slate-500">
                                    ${formatAmount(display.usdAmount)} USD credited
                                  </div>
                                  <div className="text-[10px] tabular-nums text-slate-400">
                                    1 USDT = {formatRate(display.usdtRate)} USD
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="text-[13px] font-semibold tabular-nums text-slate-900">
                                    {dep.amountBDT ? `${formatMoney(dep.amountBDT)} BDT` : "—"}
                                  </div>
                                  <div className="text-[11px] tabular-nums text-slate-500">
                                    ${formatMoney(dep.creditedUSD || dep.amount)} credited
                                  </div>
                                </>
                              )}
                            </td>
                            <td className="px-4 py-3 align-top">
                              <div className="max-w-[130px] truncate text-[13px] font-medium text-slate-700" title={dep.paymentMethod || ""}>
                                {dep.paymentMethod || "—"}
                              </div>
                              {globalDeposit && dep.network ? (
                                <div className="mt-0.5 max-w-[130px] truncate text-[11px] text-slate-500" title={dep.network}>
                                  Network: {dep.network}
                                </div>
                              ) : null}
                              {dep.account ? (
                                <div className="mt-0.5 max-w-[130px] truncate text-[11px] text-slate-400" title={dep.account}>
                                  {dep.account}
                                </div>
                              ) : null}
                            </td>
                            <td className="px-4 py-3 align-top">
                              <div className="flex items-center gap-1">
                                <span
                                  className="max-w-[150px] truncate font-mono text-xs text-slate-600"
                                  title={dep.transactionRef || ""}
                                >
                                  {dep.transactionRef || "—"}
                                </span>
                                {dep.transactionRef ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      copyToClipboard(dep.transactionRef, "Transaction ID");
                                    }}
                                    aria-label="Copy transaction ID"
                                    title="Copy transaction ID"
                                    className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-primary"
                                  >
                                    <Copy size={12} aria-hidden="true" />
                                  </button>
                                ) : null}
                              </div>
                              {dep.referenceId ? (
                                <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400" title={dep.referenceId}>
                                  Ref: {dep.referenceId}
                                </div>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 align-top">
                              <StatusBadge status={dep.status} />
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 align-top">{screenshotButton(dep)}</td>
                            <td className="whitespace-nowrap px-4 py-3 align-top">
                              <div className="flex items-center justify-end gap-1.5">
                                {pending ? (
                                  canApprove || canReject ? (
                                    <>
                                      {canApprove ? approveButton(dep) : null}
                                      {canReject ? rejectButton(dep) : null}
                                    </>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">View only</span>
                                  )
                                ) : null}
                                {detailsButton(dep)}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <Pagination page={safePage} totalPages={totalPagesSafe} onPageChange={goToPage} />
        </>
      )}

      {/* Deposit details modal */}
      {detailId ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-3 backdrop-blur-sm sm:p-4"
          onClick={closeDetail}
          role="presentation"
        >
          <div
            ref={detailPanelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="deposit-detail-title"
            onClick={(e) => e.stopPropagation()}
            className="notice-modal-panel flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl focus:outline-none"
          >
            <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-secondary">Deposit</p>
                <h2 id="deposit-detail-title" className="mt-0.5 truncate text-base font-semibold text-slate-900">
                  {detailDeposit ? (
                    <HighlightedName
                      name={detailDeposit.customerName || detailDeposit.email || "Deposit details"}
                      className="text-sm leading-5"
                    />
                  ) : "Deposit details"}
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {detailIsGlobal ? <GlobalBadge /> : null}
                {detailDeposit ? <StatusBadge status={detailDeposit.status} /> : null}
                <button
                  type="button"
                  onClick={closeDetail}
                  aria-label="Close deposit details"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {detailLoading ? (
                <div className="flex flex-col items-center justify-center gap-2 py-14 text-sm text-slate-500" role="status">
                  <Loader2 size={20} className="animate-spin text-primary" aria-hidden="true" />
                  Loading deposit details…
                </div>
              ) : detailError ? (
                <div className="py-10 text-center" role="alert">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-500">
                    <AlertCircle size={22} aria-hidden="true" />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-slate-800">Couldn&apos;t load this deposit</p>
                  <p className="mt-1 text-xs text-slate-500">{detailError}</p>
                  <button
                    type="button"
                    onClick={() => openDetailById(detailId)}
                    className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Try again
                  </button>
                </div>
              ) : detailDeposit ? (
                <div className="space-y-4">
                  {detailDeposit.status === "pending" ? (
                    <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800">
                      <Hourglass size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <p>
                        <span className="font-semibold">Awaiting review.</span> Submitted {timeAgo(detailDeposit.createdAt)} —
                        approve to credit the customer&apos;s balance, or reject with a reason.
                      </p>
                    </div>
                  ) : null}

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 sm:grid-cols-3">
                    <DetailField label="User Name">
                      <HighlightedName name={detailDeposit.customerName || detailDeposit.email || detailDeposit.uid} className="text-xs leading-5" />
                    </DetailField>
                    <DetailField label="Group No">
                      <HighlightedGroupNo groupNo={detailDeposit.groupNo || detailDeposit.groupName || detailDeposit.customerGroupNo || detailDeposit.customerGroupName} fallback="—" showEmpty className="text-[11px] leading-4" />
                    </DetailField>
                    <DetailField label="Email">{detailDeposit.email}</DetailField>
                    <DetailField label="User UID" mono>
                      {detailDeposit.uid ? (
                        <span className="flex items-center gap-1">
                          <span className="truncate" title={detailDeposit.uid}>
                            {detailDeposit.uid}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(detailDeposit.uid, "UID")}
                            aria-label="Copy user UID"
                            className="rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-primary"
                          >
                            <Copy size={11} aria-hidden="true" />
                          </button>
                        </span>
                      ) : null}
                    </DetailField>
                    {detailIsGlobal ? (
                      <>
                        <DetailField label="Amount (USDT)">
                          {formatAmount(detailDisplay.amountUSDT)} USDT
                        </DetailField>
                        <DetailField label="Credited (USD)">
                          ${formatAmount(detailDisplay.usdAmount)}
                        </DetailField>
                        <DetailField label="Network">{detailDeposit.network}</DetailField>
                        <DetailField label="Conversion rate">
                          1 USDT = {formatRate(detailDisplay.usdtRate)} USD
                        </DetailField>
                      </>
                    ) : (
                      <>
                        <DetailField label="Amount (BDT)">
                          {detailDeposit.amountBDT ? formatMoney(detailDeposit.amountBDT) : null}
                        </DetailField>
                        <DetailField label="Credited (USD)">
                          ${formatMoney(detailDeposit.creditedUSD || detailDeposit.amount)}
                        </DetailField>
                      </>
                    )}
                    <DetailField label={detailIsGlobal ? "Wallet address" : "Account"}>
                      {detailDeposit.account}
                    </DetailField>
                    <DetailField label="Payment method">{detailDeposit.paymentMethod}</DetailField>
                    <DetailField label="Transaction ID" mono>
                      {detailDeposit.transactionRef ? (
                        <span className="flex items-center gap-1">
                          <span className="truncate" title={detailDeposit.transactionRef}>
                            {detailDeposit.transactionRef}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(detailDeposit.transactionRef, "Transaction ID")}
                            aria-label="Copy transaction ID"
                            className="rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-primary"
                          >
                            <Copy size={11} aria-hidden="true" />
                          </button>
                        </span>
                      ) : null}
                    </DetailField>
                    <DetailField label="Reference ID" mono>
                      {detailDeposit.referenceId}
                    </DetailField>
                    <DetailField label="Submitted">
                      {formatDateTime(detailDeposit.createdAt)}
                      {detailDeposit.createdAt ? (
                        <span className="ml-1.5 text-slate-400">({timeAgo(detailDeposit.createdAt)})</span>
                      ) : null}
                    </DetailField>
                    {detailDeposit.status === "approved" ? (
                      <DetailField label="Approved at">{formatDateTime(detailDeposit.approvedAt)}</DetailField>
                    ) : null}
                    {detailDeposit.status === "rejected" ? (
                      <DetailField label="Rejected at">{formatDateTime(detailDeposit.rejectedAt)}</DetailField>
                    ) : null}
                    {detailDeposit.status === "approved" && detailDeposit.approverUid ? (
                      <DetailField label="Approved by (UID)" mono>
                        {detailDeposit.approverUid}
                      </DetailField>
                    ) : null}
                    <DetailField label="Deposit ID" mono>
                      {String(detailDeposit._id)}
                    </DetailField>
                  </dl>

                  {/* Payment proof */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Payment screenshot</h3>
                      {detailDeposit.screenshot ? (
                        <button
                          type="button"
                          onClick={() => setPreviewImg({ src: detailDeposit.screenshot, label: "Payment Screenshot" })}
                          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-primary hover:text-primary"
                        >
                          <Eye size={12} aria-hidden="true" /> View full size
                        </button>
                      ) : null}
                    </div>
                    {detailDeposit.screenshot ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={detailDeposit.screenshot}
                        alt="Payment screenshot submitted by the customer"
                        className="mx-auto mt-3 max-h-56 w-auto max-w-full rounded-lg border border-slate-200 bg-white object-contain"
                      />
                    ) : (
                      <p className="mt-2 text-xs text-slate-400">No payment screenshot attached to this deposit.</p>
                    )}
                  </div>

                  {detailDeposit.status === "rejected" ? (
                    <div className="rounded-xl border border-red-200 bg-red-50/70 p-3.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-red-400">Rejection details</h3>
                      <p className="mt-1.5 break-words text-[13px] text-slate-700">
                        {detailDeposit.rejectionReason || detailDeposit.reason || "No reason recorded."}
                      </p>
                      {detailDeposit.rejectionFile ? (
                        <button
                          type="button"
                          onClick={() => setPreviewImg({ src: detailDeposit.rejectionFile, label: "Rejection Supporting File" })}
                          className="mt-2 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                        >
                          <Eye size={13} aria-hidden="true" /> View supporting file
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            {detailDeposit ? (
              <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5">
                <p className="hidden truncate font-mono text-[10px] text-slate-400 sm:block" title={String(detailDeposit._id)}>
                  ID {String(detailDeposit._id)}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={closeDetail}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    Close
                  </button>
                  {detailDeposit.status === "pending" ? (
                    canApprove || canReject ? (
                      <>
                        {canReject ? rejectButton(detailDeposit) : null}
                        {canApprove ? approveButton(detailDeposit) : null}
                      </>
                    ) : (
                      <span className="text-xs text-slate-400">You have view-only access</span>
                    )
                  ) : null}
                </div>
              </footer>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Screenshot lightbox */}
      {previewImg ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setPreviewImg(null)}
          role="presentation"
        >
          <div className="relative mx-auto max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewImg(null)}
              aria-label="Close image preview"
              className="absolute -right-3 -top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-700 shadow-lg transition hover:text-slate-900"
            >
              <X size={16} aria-hidden="true" />
            </button>
            {previewImg.label ? (
              <p className="mb-2 text-center text-sm font-medium text-white">{previewImg.label}</p>
            ) : null}
            {previewLoading ? (
              <div className="flex items-center gap-2 rounded-xl bg-white px-6 py-8 text-sm text-slate-700" role="status">
                <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Loading file…
              </div>
            ) : previewImg.src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewImg.src}
                alt={previewImg.label || "Payment proof"}
                className="mx-auto max-h-[85vh] w-auto rounded-lg"
              />
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
