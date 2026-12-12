"use client";

import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { Plus, X } from "lucide-react";
import { authFetch, authJson } from "@/lib/authFetch";

function accountLabel(acc) {
  const name = acc?.displayName || acc?.metaAccountName || acc?.name || "Ad Account";
  const id = String(acc?.metaAccountId || acc?.accountId || "").replace(/^act_/i, "");
  return id ? `${name} - ${id}` : name;
}

// Request Business Manager access through the existing support-ticket system.
// No new collection, field or API is introduced: the request is a real ticket
// in `supportTickets`, so staff see it in their normal queue with replies,
// stages and notifications, and the ad accounts are ownership-checked by the
// existing POST /api/user/support-tickets route.
export default function BMAccessModal({ open, onClose, user, adAccounts = [], initialAccountId = null, onSubmitted }) {
  const [rows, setRows] = useState([""]);
  const [bmId, setBmId] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [savedBmIds, setSavedBmIds] = useState([]);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!open) return;
    setRows([initialAccountId || ""]);
    setBmId("");
    setNote("");
    setErrors({});
    setSubmitting(false);

    // "Your Business Managers" can only show IDs this customer actually
    // submitted before. They are read from the existing ad-account requests;
    // nothing is hardcoded or invented here.
    let active = true;
    if (user?.uid) {
      authJson("/api/user/ad-account-requests?page=1&limit=100", {}, user)
        .then(({ ok, data }) => {
          if (!active || !ok || !data?.success) return;
          const ids = (data.requests || [])
            .map((r) => String(r.businessManagerId || "").trim())
            .filter(Boolean);
          setSavedBmIds([...new Set(ids)].slice(0, 12));
        })
        .catch(() => {});
    }
    return () => { active = false; };
  }, [open, initialAccountId, user]);
  /* eslint-enable react-hooks/set-state-in-effect */

  if (!open) return null;

  const addRow = () => {
    setRows((prev) => [...prev, ""]);
    setErrors((e) => ({ ...e, accounts: "" }));
  };
  const removeRow = (index) => setRows((prev) => (prev.length === 1 ? [""] : prev.filter((_, i) => i !== index)));
  const updateRow = (index, value) => {
    setRows((prev) => prev.map((v, i) => (i === index ? value : v)));
    setErrors((e) => ({ ...e, accounts: "" }));
  };

  const submit = async () => {
    const selected = rows.filter(Boolean);
    const nextErrors = {};
    if (selected.length === 0) nextErrors.accounts = "Select at least one ad account.";
    if (new Set(selected).size !== selected.length) nextErrors.accounts = "Select each ad account only once.";
    if (!bmId.trim()) nextErrors.bmId = "Enter a Business Manager ID.";
    else if (bmId.trim().length > 100) nextErrors.bmId = "Business Manager ID must be 100 characters or fewer.";
    if (note.length > 2000) nextErrors.note = "Note must be 2000 characters or fewer.";
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const labels = selected.map((id) => {
      const acc = adAccounts.find((a) => String(a._id) === String(id));
      return accountLabel(acc || { _id: id });
    });
    const message = [
      "Request Business Manager Access",
      `Ad accounts: ${labels.join(", ")}`,
      `Business Manager ID: ${bmId.trim()}`,
      `Note: ${note.trim() || "-"}`,
    ].join("\n");

    setSubmitting(true);
    setErrors({});
    try {
      const res = await authFetch(
        "/api/user/support-tickets",
        {
          method: "POST",
          body: JSON.stringify({
            uid: user?.uid,
            email: user?.email,
            customerName: user?.displayName || user?.email?.split("@")[0] || "",
            subject: "Request Business Manager Access",
            category: "Account/Portal Access Issue",
            message,
            adAccountIds: selected,
            attachments: [],
          }),
        },
        user
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.message || "Could not submit the request.");
      if (onSubmitted) onSubmitted(data.ticket);
      onClose();
      Swal.fire({
        icon: "success",
        title: "Request submitted",
        text: `Your BM access request ${data.ticket?.ticketId ? `#${data.ticket.ticketId}` : ""} has been sent to support.`.trim(),
        timer: 2200,
        showConfirmButton: false,
      });
    } catch (err) {
      setErrors({ submit: err.message || "Could not submit the request." });
    } finally {
      setSubmitting(false);
    }
  };

  const gridClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm sm:p-6">
      <div role="dialog" aria-modal="true" aria-labelledby="bm-access-title"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="relative shrink-0 border-b border-slate-100 px-4 pb-3.5 pt-4 sm:px-6 sm:pb-4 sm:pt-5 pr-12">
          <h2 id="bm-access-title" className="text-base sm:text-[17px] font-bold text-slate-900">Request Business Manager Access</h2>
          <p className="mt-1 text-xs text-slate-500">Request access for one or more ad accounts to your Business Manager.</p>
          <button type="button" onClick={onClose} aria-label="Close"
            className="absolute right-4 top-4 sm:right-5 sm:top-5 flex h-8 w-8 items-center justify-center rounded-full border border-sky-500 text-sky-600 transition hover:bg-sky-50">
            <X size={16} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 sm:space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-800">Ad Accounts</label>
            <div className="space-y-2">
              {rows.map((value, index) => (
                <div key={index} className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <select value={value} onChange={(e) => updateRow(index, e.target.value)} className={`${gridClass} appearance-none pr-9`}>
                      <option value="">Select an ad account</option>
                      {adAccounts.map((acc) => (
                        <option key={acc._id} value={acc._id}>{accountLabel(acc)}</option>
                      ))}
                    </select>
                    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-slate-400">▾</span>
                  </div>
                  {rows.length > 1 && (
                    <button type="button" onClick={() => removeRow(index)} aria-label="Remove ad account"
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {errors.accounts && <p className="mt-1.5 text-xs text-red-600">{errors.accounts}</p>}
            <button type="button" onClick={addRow}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50">
              <Plus size={14} /> Add Another Ad Account
            </button>
          </div>

          <div>
            <label htmlFor="bm-access-id" className="mb-2 block text-sm font-semibold text-slate-800">Business Manager ID</label>
            <input id="bm-access-id" type="text" maxLength={100} value={bmId}
              onChange={(e) => { setBmId(e.target.value); setErrors((prev) => ({ ...prev, bmId: "" })); }}
              placeholder="Business Manager ID or email" className={gridClass} />
            {errors.bmId && <p className="mt-1.5 text-xs text-red-600">{errors.bmId}</p>}
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold text-slate-800">Your Business Managers</p>
            {savedBmIds.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {savedBmIds.map((id) => (
                  <button key={id} type="button" onClick={() => { setBmId(id); setErrors((prev) => ({ ...prev, bmId: "" })); }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-orange-400 hover:bg-orange-50">
                    <Plus size={12} /> {id}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No saved Business Managers yet. Enter the ID above.</p>
            )}
          </div>

          <div>
            <label htmlFor="bm-access-note" className="mb-2 block text-sm font-semibold text-slate-800">Note (Optional)</label>
            <textarea id="bm-access-note" rows={4} maxLength={2000} value={note}
              onChange={(e) => { setNote(e.target.value); setErrors((prev) => ({ ...prev, note: "" })); }}
              placeholder="Anything we should know" className={`${gridClass} resize-y`} />
            {errors.note && <p className="mt-1.5 text-xs text-red-600">{errors.note}</p>}
          </div>

          {errors.submit && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{errors.submit}</p>}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-slate-100 px-4 py-3.5 sm:px-6 sm:py-4">
          <button type="button" onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50">
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={submitting}
            className="rounded-lg bg-[#EA580C] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#C2410C] disabled:opacity-60">
            {submitting ? "Submitting..." : "Submit Request"}
          </button>
        </div>
      </div>
    </div>
  );
}
