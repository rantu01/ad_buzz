"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Download, FileImage, Loader2, X } from "lucide-react";
import ModalFrame from "./ModalFrame";
import { authFetch } from "@/lib/authFetch";
import { formatDateTime } from "@/lib/dateFormat";

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (!Number.isFinite(value) || value <= 0) return "";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

// Protected payment-proof viewer: the image lives behind an authenticated API
// route, so it is fetched with the Firebase Bearer token as a blob and shown
// through a temporary object URL (never a public URL). The object URL is
// revoked when the modal closes or the proof changes.
export default function RefundProofModal({ refundId, requestId, proof, endpoint, user, onClose }) {
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ loading: true, error: "", url: "", type: "" });

  useEffect(() => {
    let cancelled = false;
    let objectUrl = "";

    (async () => {
      try {
        const res = await authFetch(endpoint, {}, user);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.message || "Unable to load the payment proof.");
        }
        const blob = await res.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setState({
          loading: false,
          error: "",
          url: objectUrl,
          type: blob.type || proof?.type || "image/*",
        });
      } catch (error) {
        if (!cancelled) {
          setState({
            loading: false,
            error: error?.message || "Unable to load the payment proof.",
            url: "",
            type: "",
          });
        }
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [endpoint, proof?.type, reloadKey, user]);

  const downloadName = proof?.name || `payment-proof-${requestId || refundId || "refund"}`;

  const handleDownload = () => {
    if (!state.url) return;
    const link = document.createElement("a");
    link.href = state.url;
    link.download = downloadName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const metaParts = [];
  if (proof?.uploadedAt) metaParts.push(`Uploaded ${formatDateTime(proof.uploadedAt)}`);
  if (proof?.uploadedByName) metaParts.push(`by ${proof.uploadedByName}`);
  if (proof?.size) metaParts.push(formatBytes(proof.size));

  return (
    <ModalFrame onClose={onClose} labelledBy="refund-proof-modal-title" className="max-w-3xl">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-orange-600">
            Payment Proof
          </p>
          <h2
            id="refund-proof-modal-title"
            className="mt-0.5 truncate text-base font-semibold text-slate-900"
          >
            {requestId ? `Refund ${requestId}` : "Payment proof"}
          </h2>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {proof?.name || downloadName}
          </p>
        </div>
        <button
          type="button"
          data-autofocus
          onClick={onClose}
          aria-label="Close payment proof"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50/60 p-4 sm:p-5">
        {state.loading ? (
          <div
            className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-slate-500"
            role="status"
          >
            <Loader2 size={22} className="animate-spin text-orange-600" aria-hidden="true" />
            Loading payment proof…
          </div>
        ) : state.error ? (
          <div className="py-12 text-center" role="alert">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-500">
              <AlertCircle size={22} aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold text-slate-800">
              Couldn&apos;t load the payment proof
            </p>
            <p className="mt-1 text-xs text-slate-500">{state.error}</p>
            <button
              type="button"
              onClick={() => {
                setState({ loading: true, error: "", url: "", type: "" });
                setReloadKey((key) => key + 1);
              }}
              className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
            >
              Try again
            </button>
          </div>
        ) : (
          <figure className="space-y-3">
            <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 sm:p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={state.url}
                alt={`Payment proof for refund ${requestId || refundId || ""}`.trim()}
                className="max-h-[62vh] w-auto max-w-full rounded-lg object-contain"
              />
            </div>
            <figcaption className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <FileImage size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
              <span className="break-all font-medium text-slate-700">{proof?.name || downloadName}</span>
              {metaParts.length > 0 ? (
                <span className="text-slate-400">· {metaParts.join(" · ")}</span>
              ) : null}
            </figcaption>
          </figure>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Close
        </button>
        <button
          type="button"
          onClick={handleDownload}
          disabled={state.loading || !state.url}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-600 to-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:from-orange-700 hover:to-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download size={14} aria-hidden="true" />
          Download
        </button>
      </footer>
    </ModalFrame>
  );
}
