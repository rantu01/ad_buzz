"use client";
import { HighlightedName } from "@/app/Component/UserIdentity";

/* eslint-disable react-hooks/set-state-in-effect */
// Data-loading effects follow the same pattern as the existing dashboard
// pages: loading flags are set synchronously, then resolved asynchronously.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useUserAlerts } from "../components/UserAlertProvider";
import { authFetch, authJson } from "@/lib/authFetch";
import { validateRequestPayload, validateCustomerInfo, STATUS_LABELS, STATUS_STYLES, statusLabel } from "@/lib/adAccountRequestConstants";
import { formatDateTime } from "@/lib/dateFormat";
import Pagination from "@/app/Component/Pagination";
import Swal from "sweetalert2";
import { Loader2, Send, FilePlus2, Eye, X, AlertCircle, ExternalLink, RefreshCw, ArrowUpRight, ChevronLeft, ChevronDown, Plus, Layers } from "lucide-react";

const EMPTY_FORM = {
  platform: "",
  adAccountName: "",
  monthlyBudget: "",
  productType: "",
  product: "",
  businessManagerId: "",
  websitePageLinks: [""],
};

const FIELD_ORDER = ["platform", "adAccountName", "monthlyBudget", "productType", "product", "businessManagerId", "websitePageLinks"];

function websiteLinksForRequest(request) {
  if (Array.isArray(request?.websitePageLinks) && request.websitePageLinks.length > 0) {
    return request.websitePageLinks;
  }
  return request?.websitePageLink ? [request.websitePageLink] : [];
}

function StatusPill({ status }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-1 sm:py-0.5 text-[11px] sm:text-[11px] font-semibold ${STATUS_STYLES[status] || STATUS_STYLES.pending}`}>
      {statusLabel(status)}
    </span>
  );
}

// Compact field styling matching the request-composer reference: small
// labels, tightly spaced inputs, hairline borders and a single accent.
function FormField({ id, label, error, children, className = "" }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-[10px] font-medium text-slate-600">{label}</label>
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1 flex items-center gap-1 text-[10px] font-medium text-rose-600" role="alert">
          <AlertCircle size={11} aria-hidden="true" /> {error}
        </p>
      )}
    </div>
  );
}

function compactInput(error) {
  return `h-[36px] sm:h-[30px] w-full rounded-md border bg-white px-2.5 sm:px-3 text-[11px] sm:text-[11px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#E24B0B] focus:ring-2 focus:ring-[#E24B0B]/10 ${error ? "border-rose-400" : "border-[#D9D9E3] hover:border-[#C2C2D0]"}`;
}

function textareaClass(error) {
  return `w-full rounded-md border bg-white px-3 py-2 sm:py-2.5 text-[11px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#E24B0B] focus:ring-2 focus:ring-[#E24B0B]/10 ${error ? "border-rose-400" : "border-[#D9D9E3] hover:border-[#C2C2D0]"} resize-y`;
}

const toolbarButton = "inline-flex h-[40px] sm:h-[28px] items-center gap-1.5 sm:gap-1 rounded-md border border-[#DCDCE5] bg-white px-2.5 sm:px-3 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E24B0B]";

const submitButton = "inline-flex h-[40px] sm:h-[28px] items-center gap-1.5 sm:gap-1 rounded-md bg-[#E24B0B] px-2.5 sm:px-3 text-[11px] font-semibold text-white transition hover:bg-[#C93F08] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#9A3207] disabled:cursor-wait disabled:opacity-60";

function SkeletonRequestCard() {
  return (
    <article className="animate-pulse p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="h-3 w-24 bg-slate-200 rounded" />
          <div className="mt-1 h-3 w-3/4 bg-slate-200 rounded" />
        </div>
        <div className="h-7 w-20 shrink-0 rounded-full bg-slate-200" />
      </div>
      <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
        <div><div className="h-3 w-24 bg-slate-200 rounded" /></div>
        <div><div className="h-3 w-24 bg-slate-200 rounded" /></div>
        <div className="text-right"><div className="h-3 w-20 bg-slate-200 rounded" /></div>
      </div>
    </article>
  );
}

// Renders a platform's configured logo with a graceful initial-letter fallback
// when no logo is configured or the image fails to load.
function PlatformLogo({ platform, size = "h-6 w-6", className = "" }) {
  const [broken, setBroken] = useState(false);
  const logoSrc = platform?.logo ? `/api/admin/platforms/${encodeURIComponent(String(platform.id))}/logo` : null;
  if (!logoSrc || broken) {
    return (
      <div className={`flex items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-[10px] font-medium text-slate-500 ${size} ${className}`}>
        {(platform?.name || "").charAt(0).toUpperCase() || "?"}
      </div>
    );
  }
  return (
    <img
      src={logoSrc}
      alt=""
      className={`rounded-md object-cover border border-slate-200 bg-slate-50 ${size} ${className}`}
      aria-hidden="true"
      onError={() => setBroken(true)}
    />
  );
}

function RequestCard({ request, onOpen, platformById }) {
  const links = websiteLinksForRequest(request);
  const plat = platformById?.[request.platformId] || { id: request.platformId, name: request.platform };
  return (
    <article
      onClick={() => onOpen(request)}
      className="p-3.5 space-y-2.5 cursor-pointer transition-colors hover:bg-slate-50/50"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <PlatformLogo platform={plat} size="h-4 w-4" className="shrink-0" />
            <p className="text-[11px] font-mono text-slate-400 truncate max-w-[130px]">{request.platform}</p>
          </div>
          <p className="mt-0.5 truncate text-[13px] font-medium text-slate-900" title={request.adAccountName}>
            {request.adAccountName}
          </p>
        </div>
        <StatusPill status={request.status} />
      </div>
      <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2 text-[11px]">
        <div>
          <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Monthly Budget</span>
          <span className="font-semibold text-slate-900 tabular-nums">${Number(request.monthlyBudget || 0).toFixed(2)}</span>
        </div>
        <div>
          <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Product Type</span>
          <span className="font-medium text-slate-700 truncate max-w-[90px]">{request.productType || "—"}</span>
        </div>
        <div className="text-right">
          <span className="block text-[10px] text-slate-400 uppercase tracking-wide">Request Date</span>
          <span className="font-medium text-slate-700 truncate max-w-[90px]">{formatDateTime(request.createdAt)}</span>
        </div>
      </div>
      {links.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] text-slate-400 uppercase tracking-wide">Website / Page Links</p>
            <p className="text-[11px] text-slate-700 truncate max-w-[120px]">{links[0].replace(/^https?:\/\//, "")}{links.length > 1 ? ` +${links.length - 1}` : ""}</p>
          </div>
          <span className="shrink-0 text-[11px] font-medium text-slate-500">View details</span>
        </div>
      )}
    </article>
  );
}

export default function AdAccountRequestPage() {
  const { user, loading: authLoading } = useAuth();
  const { notifSeq, markReadByRef } = useUserAlerts();
  const router = useRouter();

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [platforms, setPlatforms] = useState([]);
  const [platformsLoading, setPlatformsLoading] = useState(true);
  const [platformsError, setPlatformsError] = useState("");
  const [productTypes, setProductTypes] = useState([]);
  const [productTypesLoading, setProductTypesLoading] = useState(true);
  const [productTypesError, setProductTypesError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");

  const [requests, setRequests] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  const [selected, setSelected] = useState(null);
  const [infoText, setInfoText] = useState("");
  const [infoError, setInfoError] = useState("");
  const [infoSubmitting, setInfoSubmitting] = useState(false);
  const dialogRef = useRef(null);
  const dialogTitleRef = useRef(null);
  const formRef = useRef(null);

  const loadPlatforms = useCallback(async () => {
    if (!user?.uid) return;
    setPlatformsLoading(true);
    setPlatformsError("");
    try {
      const { ok, data } = await authJson("/api/ad-account-requests/platforms", {}, user);
      if (!ok || !data.success) throw new Error(data.message || "Unable to load platforms.");
      setPlatforms(data.platforms || []);
    } catch (error) {
      setPlatformsError(error.message || "Unable to load platforms.");
    } finally {
      setPlatformsLoading(false);
    }
  }, [user]);

  const platformById = useMemo(() => {
    const map = {};
    for (const p of platforms) map[p.id] = p;
    return map;
  }, [platforms]);

  const platformByName = useMemo(() => {
    const map = {};
    for (const p of platforms) map[p.name] = p;
    return map;
  }, [platforms]);

  const loadProductTypes = useCallback(async () => {
    if (!user?.uid) return;
    setProductTypesLoading(true);
    setProductTypesError("");
    try {
      const { ok, data } = await authJson("/api/product-types", {}, user);
      if (!ok || !data.success) throw new Error(data.message || "Unable to load product types.");
      setProductTypes(data.productTypes || []);
    } catch (error) {
      setProductTypesError(error.message || "Unable to load product types.");
    } finally {
      setProductTypesLoading(false);
    }
  }, [user]);

  const loadRequests = useCallback(async (targetPage = page) => {
    if (!user?.uid) return;
    setListLoading(true);
    setListError("");
    try {
      const params = new URLSearchParams({ page: String(targetPage), limit: "10" });
      const { ok, data } = await authJson(`/api/user/ad-account-requests?${params}`, {}, user);
      if (!ok || !data.success) throw new Error(data.message || "Unable to load your requests.");
      setRequests(data.requests || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
    } catch (error) {
      setListError(error.message || "Unable to load your requests.");
    } finally {
      setListLoading(false);
    }
  }, [user, page]);

  useEffect(() => { loadPlatforms(); }, [loadPlatforms]);
  useEffect(() => { loadProductTypes(); }, [loadProductTypes]);
  useEffect(() => { loadRequests(page); }, [page, reloadKey, loadRequests]);
  // Live status updates: a notification about this request refreshes the list.
  useEffect(() => {
    if (notifSeq > 0) loadRequests(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifSeq]);

  // Notification deep-link: open the exact referenced request once.
  useEffect(() => {
    if (!user?.uid) return;
    let id = null;
    try { id = window.sessionStorage.getItem("ab_open_ad_request"); } catch { /* ignore */ }
    if (!id) return;
    try { window.sessionStorage.removeItem("ab_open_ad_request"); } catch { /* ignore */ }
    (async () => {
      const { ok, data } = await authJson(`/api/user/ad-account-requests?id=${encodeURIComponent(id)}`, {}, user);
      if (ok && data.success && data.request) {
        setSelected(data.request);
        setInfoText("");
        setInfoError("");
        markReadByRef("ad_account_request", id);
      }
    })();
  }, [user, reloadKey, markReadByRef]);

  useEffect(() => {
    if (!selected || !dialogRef.current) return;
    if (!dialogRef.current.open) dialogRef.current.showModal();
    dialogTitleRef.current?.focus();
  }, [selected]);

  const changeField = (field, value) => {
    const nextForm = { ...form, [field]: value };
    setForm(nextForm);
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        const check = validateRequestPayload(nextForm);
        if (check.ok || !check.errors[field]) delete next[field];
        else next[field] = check.errors[field];
        return next;
      });
    }
  };

  const blurField = (field) => {
    const check = validateRequestPayload(form);
    if (field === "websitePageLinks") {
      setErrors((prev) => {
        const next = Object.fromEntries(Object.entries(prev).filter(([key]) => !key.startsWith("websitePageLinks")));
        Object.entries(check.errors)
          .filter(([key]) => key.startsWith("websitePageLinks"))
          .forEach(([key, message]) => { next[key] = message; });
        return next;
      });
    } else if (check.errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: check.errors[field] }));
    }
  };

  const clearForm = () => {
    setForm(EMPTY_FORM);
    setErrors({});
    setNotice("");
  };

  const updateWebsiteLink = (index, value) => {
    const websitePageLinks = [...form.websitePageLinks];
    websitePageLinks[index] = value;
    const nextForm = { ...form, websitePageLinks };
    setForm(nextForm);
    if (Object.keys(errors).some((key) => key.startsWith("websitePageLinks"))) {
      const check = validateRequestPayload(nextForm);
      setErrors((prev) => {
        const next = Object.fromEntries(Object.entries(prev).filter(([key]) => !key.startsWith("websitePageLinks")));
        Object.entries(check.errors)
          .filter(([key]) => key.startsWith("websitePageLinks"))
          .forEach(([key, message]) => { next[key] = message; });
        return next;
      });
    }
  };

  const addWebsiteLink = () => {
    setForm((prev) => ({ ...prev, websitePageLinks: [...prev.websitePageLinks, ""] }));
  };

  const removeWebsiteLink = (index) => {
    const websitePageLinks = form.websitePageLinks.filter((_, linkIndex) => linkIndex !== index);
    const nextForm = { ...form, websitePageLinks };
    setForm(nextForm);
    const check = validateRequestPayload(nextForm);
    setErrors((prev) => {
      const next = Object.fromEntries(Object.entries(prev).filter(([key]) => !key.startsWith("websitePageLinks")));
      Object.entries(check.errors)
        .filter(([key]) => key.startsWith("websitePageLinks"))
        .forEach(([key, message]) => { next[key] = message; });
      return next;
    });
  };

  const handleAddAnother = () => {
    clearForm();
    setTimeout(() => document.getElementById("aar-platform")?.focus(), 0);
  };

  const handleCancel = async () => {
    const result = await Swal.fire({
      title: "Discard this request?",
      text: "Your entries will be cleared and you will return to the dashboard.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Discard request",
      cancelButtonText: "Keep editing",
      confirmButtonColor: "#E24B0B",
      focusCancel: true,
      reverseButtons: true,
    });
    if (!result.isConfirmed) return;
    clearForm();
    router.push("/user-dashboard");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setNotice("");

    const check = validateRequestPayload(form);
    if (!check.ok) {
      setErrors(check.errors);
      Swal.fire({ icon: "warning", title: "Check the highlighted fields", timer: 1800, showConfirmButton: false });
      const invalidField = FIELD_ORDER.find((field) =>
        check.errors[field] || Object.keys(check.errors).some((key) => key.startsWith(`${field}.`))
      );
      const firstInvalidId = invalidField === "websitePageLinks"
        ? "aar-websitePageLinks-0"
        : `aar-${invalidField}`;
      setTimeout(() => document.getElementById(firstInvalidId)?.focus(), 60);
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch(
        "/api/user/ad-account-requests",
        { method: "POST", body: JSON.stringify(form) },
        user
      );
      const data = await res.json().catch(() => ({}));
      const ok = res.ok;
      if (!ok || !data.success) {
        if (data.errors) setErrors(data.errors);
        throw new Error(data.message || "Your request could not be submitted.");
      }
      setForm(EMPTY_FORM);
      setErrors({});
      setPage(1);
      setReloadKey((k) => k + 1);
      setNotice("Your request was submitted successfully.");
      await Swal.fire({ icon: "success", title: "Request submitted", text: "Our team will review it shortly.", timer: 1800, showConfirmButton: false });
    } catch (error) {
      Swal.fire({ icon: "error", title: "Submission failed", text: error.message || "Please try again.", confirmButtonColor: "#F59E0B" });
    } finally {
      setSubmitting(false);
    }
  };

  const openDetails = (request) => {
    // The request-history response already contains every field shown here.
    setSelected(request);
    setInfoText("");
    setInfoError("");
    markReadByRef("ad_account_request", String(request._id));
  };

  const closeDetails = () => {
    dialogRef.current?.close();
    setSelected(null);
    setInfoError("");
  };

  const submitInfo = async (event) => {
    event.preventDefault();
    if (infoSubmitting || !selected) return;
    const check = validateCustomerInfo({ message: infoText });
    if (!check.ok) {
      setInfoError(check.errors.message);
      return;
    }
    setInfoSubmitting(true);
    setInfoError("");
    try {
      const { ok, data } = await authJson("/api/user/ad-account-requests", {
        method: "PATCH",
        body: JSON.stringify({ id: selected._id, message: check.value.message }),
      }, user);
      if (!ok || !data.success) throw new Error(data.message || "Unable to send the information.");
      setSelected(data.request);
      setInfoText("");
      setReloadKey((k) => k + 1);
      setNotice("Your information was sent for review.");
      Swal.fire({ target: dialogRef.current || undefined, icon: "success", title: "Information sent", timer: 1500, showConfirmButton: false });
    } catch (error) {
      setInfoError(error.message || "Unable to send the information.");
    } finally {
      setInfoSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-w-0 space-y-5 sm:space-y-6" role="status">
        <div className="animate-pulse">
          <div className="h-3 w-24 bg-slate-200 rounded" />
          <div className="h-7 w-44 bg-slate-200 rounded mt-2" />
          <div className="h-4 w-60 max-w-full bg-slate-200 rounded mt-2" />
        </div>
        <div className="animate-pulse space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-sm">
            <div className="h-4 w-1/3 bg-slate-200 rounded mb-3" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="h-10 bg-slate-200 rounded" />
              <div className="h-10 bg-slate-200 rounded" />
              <div className="h-10 bg-slate-200 rounded sm:col-span-2" />
              <div className="h-10 bg-slate-200 rounded sm:col-span-2" />
              <div className="h-10 bg-slate-200 rounded sm:col-span-2" />
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-sm">
            <div className="h-4 w-1/4 bg-slate-200 rounded mb-3" />
            <div className="h-50 bg-slate-200 rounded" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      <div aria-live="polite" className="sr-only">{notice}</div>

      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Request Ad Account</h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">Submit a request for a new ad account.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button type="button" onClick={handleAddAnother} className={`${toolbarButton} flex-1 sm:flex-initial justify-center`}>
            <Plus size={13} aria-hidden="true" /> <span className="hidden sm:inline">Add another request</span>
          </button>
          <button type="button" disabled title="Bulk requests are not available" className={`${toolbarButton} disabled:cursor-not-allowed disabled:opacity-60 flex-1 sm:flex-initial justify-center`}>
            <Layers size={13} aria-hidden="true" /> <span className="hidden sm:inline">Bulk</span>
          </button>
          <button type="button" onClick={handleCancel} className={`${toolbarButton} flex-1 sm:flex-initial justify-center`}>
            <span className="hidden sm:inline">Cancel</span>
            <X size={13} className="sm:hidden" aria-hidden="true" />
          </button>
          <button type="submit" form="ad-account-request-form" disabled={submitting} aria-busy={submitting} className={`${submitButton} flex-1 sm:flex-initial justify-center`}>
            {submitting ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Send size={13} aria-hidden="true" />}
            <span className="hidden sm:inline">{submitting ? "Submitting…" : "Submit request"}</span>
          </button>
        </div>
      </div>

      {/* Composer errors — wrapping flex banner */}
      {(platformsError || productTypesError) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm">
          <span className="min-w-0 flex-1 break-words">
            {platformsError ? `Platforms: ${platformsError}` : ""}
            {platformsError && productTypesError ? " · " : ""}
            {productTypesError ? `Product types: ${productTypesError}` : ""}
          </span>
          <button type="button" onClick={() => { loadPlatforms(); loadProductTypes(); }}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
            Retry
          </button>
        </div>
      )}

      {/* Request composer */}
      <form id="ad-account-request-form" ref={formRef} onSubmit={handleSubmit} noValidate className="overflow-hidden rounded-xl border border-[#E4E4EC] bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#EDEDF3] px-3 sm:px-4 py-2.5">
          <h2 className="text-[12px] font-bold text-slate-800">Ad account details</h2>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 w-full">
            <label htmlFor="aar-platform" className="text-[10px] font-medium text-slate-600 shrink-0">Select platform</label>
            <div className="relative w-full sm:w-[122px]">
              {form.platform && (
                <span className="absolute left-2 top-1/2 -translate-y-1/2 shrink-0" aria-hidden="true">
                  {platformByName[form.platform] ? (
                    <PlatformLogo platform={platformByName[form.platform]} size="h-[14px] w-[14px]" />
                  ) : (
                    <div className="flex h-[14px] w-[14px] items-center justify-center rounded-full bg-[#0866FF] text-[8px] font-bold text-white">
                      {form.platform.charAt(0).toUpperCase()}
                    </div>
                  )}
                </span>
              )}
              <select
                id="aar-platform"
                name="platform"
                value={form.platform}
                onChange={(e) => changeField("platform", e.target.value)}
                onBlur={() => blurField("platform")}
                className={`h-[36px] sm:h-[28px] w-full appearance-none rounded-md border bg-white pl-6 pr-6 text-[11px] font-medium text-slate-700 outline-none transition focus:border-[#E24B0B] focus:ring-2 focus:ring-[#E24B0B]/10 ${errors.platform ? "border-rose-400" : "border-[#D9D9E3]"}`}
                aria-invalid={!!errors.platform}
                aria-describedby={errors.platform ? "aar-platform-error" : undefined}
                disabled={platformsLoading || Boolean(platformsError) || platforms.length === 0}
                required
              >
                <option value="">{platformsLoading ? "Loading…" : "Select platform"}</option>
                {platforms.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
              </select>
              <ChevronDown size={12} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            </div>
            {errors.platform && <p id="aar-platform-error" className="text-[10px] font-medium text-rose-600 sm:ml-auto" role="alert">{errors.platform}</p>}
          </div>
        </div>

        <div>
          <section className="grid grid-cols-1 gap-3 border-b border-[#EDEDF3] px-3 sm:px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-4">
            <h3 className="pt-0.5 text-[10px] sm:text-[11px] font-bold text-slate-800 sm:pt-0">Account</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-2">
              <div className="sm:col-span-2">
                <span className="mb-1 block text-[10px] font-medium text-slate-600">Account</span>
                <div className="flex h-[36px] sm:h-[36px] items-center justify-between rounded-md border border-[#D9D9E3] bg-white px-2.5 sm:px-3 text-[11px] sm:text-sm text-slate-700" title={user?.email || "Your account"}>
                  <HighlightedName name={user?.displayName || user?.email || "My account"} className="text-[11px] sm:text-xs leading-4 max-w-full" />
                  <ChevronDown size={12} className="ml-2 shrink-0 text-slate-400" aria-hidden="true" />
                </div>
              </div>
              <FormField id="aar-adAccountName" label="Ad account name" error={errors.adAccountName} className="sm:col-span-2">
                <input
                  id="aar-adAccountName"
                  name="adAccountName"
                  type="text"
                  value={form.adAccountName}
                  onChange={(e) => changeField("adAccountName", e.target.value)}
                  onBlur={() => blurField("adAccountName")}
                  placeholder="Ad account name"
                  maxLength={200}
                  className={compactInput(errors.adAccountName)}
                  aria-invalid={!!errors.adAccountName}
                  aria-describedby={errors.adAccountName ? "aar-adAccountName-error" : undefined}
                  required
                />
              </FormField>
            </div>
            {platformsError && <p className="mt-2 text-[10px] text-rose-600 sm:col-start-2">{platformsError} <button type="button" onClick={loadPlatforms} className="underline">Retry</button></p>}
            {!platformsLoading && !platformsError && platforms.length === 0 && (
              <p className="mt-2 text-[10px] text-slate-500 sm:col-start-2">No active platforms are configured yet. Please contact support.</p>
            )}
          </section>

          <section className="grid grid-cols-1 gap-3 border-b border-[#EDEDF3] px-3 sm:px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-4">
            <h3 className="pt-0.5 text-[10px] sm:text-[11px] font-bold text-slate-800 sm:pt-0">Spend &amp; products</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-2">
              <FormField id="aar-monthlyBudget" label="Monthly budget (USD)" error={errors.monthlyBudget} className="sm:col-span-2">
                <div className="relative">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] sm:text-sm text-slate-500" aria-hidden="true">$</span>
                  <input
                    id="aar-monthlyBudget"
                    name="monthlyBudget"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    value={form.monthlyBudget}
                    onChange={(e) => changeField("monthlyBudget", e.target.value)}
                    onBlur={() => blurField("monthlyBudget")}
                    placeholder="Monthly budget"
                    className={`${compactInput(errors.monthlyBudget)} pl-6`}
                    aria-invalid={!!errors.monthlyBudget}
                    aria-describedby={errors.monthlyBudget ? "aar-monthlyBudget-error" : undefined}
                    required
                  />
                </div>
              </FormField>
              <FormField id="aar-productType" label="Product Type" error={errors.productType} className="sm:col-span-2">
                <select
                  id="aar-productType"
                  name="productType"
                  value={form.productType}
                  onChange={(e) => changeField("productType", e.target.value)}
                  onBlur={() => blurField("productType")}
                  className={`${compactInput(errors.productType)} w-full`}
                  aria-invalid={!!errors.productType}
                  aria-describedby={errors.productType ? "aar-productType-error" : undefined}
                  disabled={productTypesLoading || Boolean(productTypesError) || productTypes.length === 0}
                  required
                >
                  <option value="">
                    {productTypesLoading ? "Loading…" : productTypesError ? "Unable to load product types" : productTypes.length ? "Select product type" : "No product types available"}
                  </option>
                  {productTypes.map((productType) => (
                    <option key={productType.id} value={productType.name}>{productType.name}</option>
                  ))}
                </select>
              </FormField>
              <FormField id="aar-product" label="Product" error={errors.product} className="sm:col-span-2">
                <input
                  id="aar-product"
                  name="product"
                  type="text"
                  value={form.product}
                  onChange={(e) => changeField("product", e.target.value)}
                  onBlur={() => blurField("product")}
                  placeholder="Cotton T-shirt"
                  maxLength={300}
                  className={compactInput(errors.product)}
                  aria-invalid={!!errors.product}
                  aria-describedby={errors.product ? "aar-product-error" : undefined}
                  required
                />
              </FormField>
            </div>
            {productTypesError && (
              <p className="mt-2 text-[10px] text-rose-600 sm:col-start-2">
                {productTypesError} <button type="button" onClick={loadProductTypes} className="underline">Retry</button>
              </p>
            )}
            {!productTypesLoading && !productTypesError && productTypes.length === 0 && (
              <p className="mt-2 text-[10px] text-slate-500 sm:col-start-2">No enabled product types are configured yet. Please contact support.</p>
            )}
          </section>

          <section className="grid grid-cols-1 gap-3 border-b border-[#EDEDF3] px-3 sm:px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-4">
            <h3 className="pt-0.5 text-[10px] sm:text-[11px] font-bold text-slate-800 sm:pt-0">Access</h3>
            <FormField id="aar-businessManagerId" label="Business Manager ID" error={errors.businessManagerId} className="sm:col-span-2">
              <div className={`flex h-[30px] sm:h-[36px] overflow-hidden rounded-md border ${errors.businessManagerId ? "border-rose-400" : "border-[#D9D9E3]"}`}>
                <span className="flex w-[62px] shrink-0 items-center justify-between border-r border-[#D9D9E3] bg-[#FAFAFC] px-2 text-[10px] font-medium text-slate-600" aria-hidden="true">
                  BM ID <ChevronDown size={11} />
                </span>
                <input
                  id="aar-businessManagerId"
                  name="businessManagerId"
                  type="text"
                  value={form.businessManagerId}
                  onChange={(e) => changeField("businessManagerId", e.target.value)}
                  onBlur={() => blurField("businessManagerId")}
                  placeholder="Business Manager ID"
                  maxLength={100}
                  className="h-full min-w-0 flex-1 border-0 bg-transparent px-2.5 sm:px-3 text-[11px] sm:text-sm text-slate-800 outline-none placeholder:text-slate-400"
                  aria-invalid={!!errors.businessManagerId}
                  aria-describedby={errors.businessManagerId ? "aar-businessManagerId-error" : undefined}
                  required
                />
              </div>
            </FormField>
          </section>

          <section className="grid grid-cols-1 gap-3 px-3 sm:px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-4">
            <h3 className="pt-1 text-[10px] sm:text-[11px] font-bold text-slate-800 sm:pt-0">Website / Page Links</h3>
            <div className="space-y-3 sm:col-span-2">
              <p className="text-[10px] sm:text-[11px] text-slate-500">Enter one or more website or page URLs. Every link is required.</p>
              {form.websitePageLinks.map((link, index) => {
                const id = `aar-websitePageLinks-${index}`;
                const error = errors[`websitePageLinks.${index}`] || errors.websitePageLinks;
                return (
                  <FormField key={id} id={id} label={`Website / Page Link ${index + 1}`} error={error}>
                    <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
                      <input
                        id={id}
                        name={`websitePageLinks[${index}]`}
                        type="url"
                        inputMode="url"
                        value={link}
                        onChange={(event) => updateWebsiteLink(index, event.target.value)}
                        onBlur={() => blurField("websitePageLinks")}
                        placeholder="https://example.com or facebook.com/your-page"
                        maxLength={2000}
                        className={`${compactInput(error)} w-full`}
                        aria-invalid={Boolean(error)}
                        aria-describedby={`aar-website-links-hint ${error ? `${id}-error` : ""}`.trim()}
                        required
                      />
                      <div className="flex items-center gap-1.5 w-full sm:w-auto">
                        {form.websitePageLinks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeWebsiteLink(index)}
                            className="inline-flex h-[40px] sm:h-[34px] w-[40px] sm:w-[38px] shrink-0 items-center justify-center rounded-md border border-[#DCDCE5] text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E24B0B]"
                            aria-label={`Remove website or page link ${index + 1}`}>
                            <X size={15} aria-hidden="true" />
                          </button>
                        )}
                        {index === form.websitePageLinks.length - 1 && (
                          <button
                            type="button"
                            onClick={addWebsiteLink}
                            className="inline-flex h-[40px] sm:h-[34px] w-[40px] sm:w-[38px] shrink-0 items-center justify-center rounded-md border border-[#DCDCE5] bg-white text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E24B0B]"
                            aria-label="Add another website or page link">
                            <Plus size={16} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </FormField>
                );
              })}
              <p id="aar-website-links-hint" className="text-[10px] text-slate-500">Use an http or https website address.</p>
            </div>
          </section>
        </div>
      </form>

      {/* Request history */}
      <section aria-labelledby="aar-history-title" className="overflow-hidden rounded-2xl border border-[#E5DED6] bg-white shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 sm:px-5 py-3 sm:py-4">
          <div>
            <h2 id="aar-history-title" className="text-sm sm:text-base font-semibold text-slate-900">My Ad Account Requests</h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500">{total} request{total === 1 ? "" : "s"} submitted</p>
          </div>
          <button type="button" onClick={() => loadRequests(page)} className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-amber-400 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700">
            <RefreshCw size={14} aria-hidden="true" /> <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        {listError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm">
            <span className="min-w-0 flex-1 break-words">{listError}</span>
            <button type="button" onClick={() => loadRequests(page)}
              className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
              Try again
            </button>
          </div>
        ) : listLoading && requests.length === 0 ? (
          <div className="flex items-center justify-center gap-2 px-4 sm:px-5 py-10 sm:py-14 text-sm text-slate-500" role="status"><Loader2 className="animate-spin" size={18} aria-hidden="true" /> Loading requests…</div>
        ) : requests.length === 0 ? (
          <div className="px-4 sm:px-5 py-10 sm:py-14 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600"><FilePlus2 size={22} aria-hidden="true" /></span>
            <p className="mt-3 text-sm font-semibold text-slate-800">No requests yet</p>
            <p className="mt-1 text-xs text-slate-500">Fill in the form above to request your first ad account.</p>
            <button type="button" onClick={() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })} className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700">Go to request form</button>
          </div>
        ) : (
          <>
            {listLoading && <div className="h-0.5 w-full animate-pulse bg-amber-300" aria-hidden="true" />}

            {/* Mobile Compact Card View (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {listLoading ? (
                Array.from({ length: 5 }).map((_, i) => <SkeletonRequestCard key={i} />)
              ) : (
                requests.map((request) => (
                  <RequestCard key={String(request._id)} request={request} onOpen={openDetails} platformById={platformById} />
                ))
              )}
            </div>

            {/* Tablet & Desktop Table View (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-xs sm:text-sm text-left">
                <thead className="border-b border-slate-200 bg-white">
                  <tr>
                    {["Platform", "Ad Account Name", "Monthly Budget", "Product Type", "Product", "Business Manager ID", "Website / Page Links", "Request Date", "Status", "Actions"].map((h) => (
                      <th key={h} scope="col" className="whitespace-nowrap px-3 sm:px-4 py-2.5 sm:py-3 text-left text-[10px] sm:text-[11px] font-bold uppercase tracking-wide text-slate-500">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requests.map((request) => (
                    <tr key={String(request._id)} className="hover:bg-slate-50/70">
                      <td className="px-3 sm:px-4 py-2.5 sm:py-3 font-medium text-slate-800">
                        <div className="flex items-center gap-2">
                          <PlatformLogo
                            platform={platformById[request.platformId] || { id: request.platformId, name: request.platform }}
                            size="h-5 w-5"
                            className="shrink-0"
                          />
                          <span className="truncate max-w-[140px]">{request.platform}</span>
                        </div>
                      </td>
                      <td className="px-3 sm:px-4 py-2.5 sm:py-3 text-slate-700">{request.adAccountName}</td>
                      <td className="whitespace-nowrap px-3 sm:px-4 py-2.5 sm:py-3 text-slate-700">${Number(request.monthlyBudget || 0).toFixed(2)}</td>
                      <td className="whitespace-nowrap px-3 sm:px-4 py-2.5 sm:py-3 text-slate-700">{request.productType || "—"}</td>
                      <td className="max-w-[150px] sm:max-w-[180px] truncate px-3 sm:px-4 py-2.5 sm:py-3 text-slate-700" title={request.product}>{request.product}</td>
                      <td className="whitespace-nowrap px-3 sm:px-4 py-2.5 sm:py-3 font-mono text-[10px] sm:text-xs text-slate-700">{request.businessManagerId}</td>
                      <td className="max-w-[180px] sm:max-w-[200px] truncate px-3 sm:px-4 py-2.5 sm:py-3">
                        {websiteLinksForRequest(request).length > 0 ? (
                          <a href={websiteLinksForRequest(request)[0]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-amber-700 hover:underline">
                            {websiteLinksForRequest(request)[0].replace(/^https?:\/\//, "")}
                            {websiteLinksForRequest(request).length > 1 ? ` +${websiteLinksForRequest(request).length - 1}` : ""}
                            <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        ) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 sm:px-4 py-2.5 sm:py-3 text-slate-500">{formatDateTime(request.createdAt)}</td>
                      <td className="whitespace-nowrap px-3 sm:px-4 py-2.5 sm:py-3"><StatusPill status={request.status} /></td>
                      <td className="whitespace-nowrap px-3 sm:px-4 py-2.5 sm:py-3">
                        <button type="button" onClick={() => openDetails(request)} className="inline-flex min-h-[36px] sm:min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] sm:text-xs font-semibold text-slate-700 transition hover:border-amber-400 hover:text-amber-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700">
                          <Eye size={14} aria-hidden="true" /> <span className="hidden sm:inline">View Details</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border-t border-slate-100 px-4 sm:px-5 py-2 sm:py-3">
              <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
            </div>
          </>
        )}
      </section>

      {/* Details dialog */}
      <dialog
        ref={dialogRef}
        onClose={() => setSelected(null)}
        onClick={(event) => { if (event.target === dialogRef.current) closeDetails(); }}
        aria-labelledby="aar-detail-title"
        className="fixed left-1/2 top-1/2 m-0 max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50"
      >
        {selected && (
          <div className="flex flex-col h-full">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 sm:px-5 py-3 sm:py-4 shrink-0">
              <div className="min-w-0">
                <h2 id="aar-detail-title" ref={dialogTitleRef} tabIndex={-1} className="text-sm sm:text-base font-semibold text-slate-900 outline-none truncate">Request details</h2>
                <p className="mt-1 text-xs text-slate-500">Submitted {formatDateTime(selected.createdAt)}</p>
              </div>
              <button type="button" onClick={closeDetails} aria-label="Close request details" className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700"><X size={18} /></button>
            </div>

            <div className="flex-1 max-h-[70vh] space-y-4 overflow-y-auto px-4 sm:px-5 py-4 sm:py-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                <div>
                  <p className="text-xs text-slate-500">Current status</p>
                  <div className="mt-2"><StatusPill status={selected.status} /></div>
                </div>
                <ArrowUpRight size={17} className="text-slate-300" aria-hidden="true" />
              </div>

              <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                {[
                  ["Platform", selected.platform],
                  ["Ad Account Name", selected.adAccountName],
                  ["Monthly Budget", `$${Number(selected.monthlyBudget || 0).toFixed(2)}`],
                  ["Product Type", selected.productType],
                  ["Product", selected.product],
                  ["Business Manager ID", selected.businessManagerId],
                ].map(([label, value]) => {
                  const isPlatform = label === "Platform";
                  const plat = isPlatform
                    ? platformById[selected?.platformId] || { id: selected?.platformId, name: selected?.platform }
                    : null;
                  return (
                    <div key={label} className="border-b border-slate-100 pb-2">
                      <dt className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
                      <dd className="mt-1 break-words text-sm text-slate-800">
                        {isPlatform ? (
                          <div className="flex items-center gap-2">
                            <PlatformLogo platform={plat} size="h-5 w-5" className="shrink-0" />
                            {value || "—"}
                          </div>
                        ) : (
                          value || "—"
                        )}
                      </dd>
                    </div>
                  );
                })}
                <div className="border-b border-slate-100 pb-2 sm:col-span-2">
                  <dt className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-slate-500">Website / Page Links</dt>
                  <dd className="mt-1 space-y-1 break-all text-sm">
                    {websiteLinksForRequest(selected).map((link, index) => (
                      <a key={`${link}-${index}`} className="block text-amber-700 hover:underline" href={link} target="_blank" rel="noopener noreferrer">
                        {link}
                      </a>
                    ))}
                  </dd>
                </div>
              </dl>

              {selected.status === "more_info_required" && (
                <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 sm:p-4">
                  <p className="text-sm font-semibold text-violet-900">Message from our team</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-violet-800">{selected.adminNote || "Please provide the requested information."}</p>
                  <form onSubmit={submitInfo} className="mt-4 space-y-2" noValidate>
                    <label htmlFor="aar-info" className="block text-xs font-semibold text-slate-700">Your response</label>
                    <textarea
                      id="aar-info"
                      rows={3}
                      value={infoText}
                      onChange={(e) => { setInfoText(e.target.value); if (infoError) setInfoError(""); }}
                      placeholder="Type the requested information here…"
                      aria-invalid={!!infoError}
                      aria-describedby={infoError ? "aar-info-error" : undefined}
                      className={textareaClass(infoError)}
                    />
                    {infoError && <p id="aar-info-error" className="text-xs font-medium text-rose-600" role="alert">{infoError}</p>}
                    <button type="submit" disabled={infoSubmitting} aria-busy={infoSubmitting} className="inline-flex w-full sm:w-auto min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-60">
                      {infoSubmitting ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
                      {infoSubmitting ? "Sending…" : "Send Information"}
                    </button>
                  </form>
                </div>
              )}

              {selected.status === "rejected" && selected.rejectionReason && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 sm:p-4">
                  <p className="text-sm font-semibold text-rose-900">Reason for rejection</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-rose-800">{selected.rejectionReason}</p>
                </div>
              )}

              {selected.status === "approved" && selected.adminNote && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 sm:p-4">
                  <p className="text-sm font-semibold text-emerald-900">Note from our team</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-emerald-800">{selected.adminNote}</p>
                </div>
              )}

              <div>
                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Status history</h3>
                <ol className="space-y-3">
                  {(selected.statusHistory || []).map((entry, index) => (
                    <li key={`${entry.at}-${index}`} className="flex gap-3">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800">{STATUS_LABELS[entry.status] || statusLabel(entry.status)}</p>
                        {entry.note && <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-slate-600">{entry.note}</p>}
                        {entry.reason && <p className="mt-0.5 text-xs text-rose-600">Reason: {entry.reason}</p>}
                        <p className="mt-0.5 text-[11px] text-slate-400">{formatDateTime(entry.at)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 bg-slate-50/70 px-4 sm:px-5 py-3 shrink-0">
              <button type="button" onClick={closeDetails} className="min-h-[40px] w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-slate-300">Close</button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
