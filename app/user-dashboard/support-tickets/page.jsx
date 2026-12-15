"use client";

import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { TICKET_STAGES, ticketStageLabel, ticketStageColor } from "@/lib/ticketStages";
import { useUserAlerts } from "../components/UserAlertProvider";
import Swal from "sweetalert2";
import NewTicketModal from "./NewTicketModal";
import Pagination from "@/app/Component/Pagination";
import { formatDate, formatDateTime } from "@/lib/dateFormat";
import { useChatMedia } from "@/app/Component/Chat/ChatMediaLightbox";
import { authFetch } from "@/lib/authFetch";

const ITEMS_PER_PAGE = 5;

function statusGroup(status) {
  const s = String(status || "open").toLowerCase();
  if (s === "closed") return "solved";
  if (s === "support_agent_reply" || s === "replied") return "waiting";
  return "progress";
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-3 w-20 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-4 w-48 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-4 w-32 bg-slate-200 rounded" /></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-3 w-16 bg-slate-200 rounded-full" /></td>
      <td className="px-4 py-3 sm:px-5 sm:py-3.5"><div className="h-3 w-32 bg-slate-200 rounded" /></td>
    </tr>
  );
}

function SkeletonTicketCard() {
  return (
    <article className="animate-pulse p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="h-3 w-20 bg-slate-200 rounded" />
          <div className="mt-1 h-3 w-3/4 bg-slate-200 rounded" />
        </div>
        <div className="h-7 w-20 shrink-0 rounded-full bg-slate-200" />
      </div>
      <div className="h-3 w-1/3 bg-slate-200 rounded" />
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="h-3 w-32 bg-slate-200 rounded" />
        </div>
        <div className="h-5 w-5 shrink-0 rounded-full bg-slate-200" />
      </div>
    </article>
  );
}

function TicketCard({ ticket, onOpen }) {
  const isUnread = Boolean(ticket.unread);
  const about =
    ticket.adAccounts && ticket.adAccounts.length
      ? ticket.adAccounts.map((a) => a.name).filter(Boolean).join(", ")
      : ticket.adAccountName || "General";
  return (
    <article
      onClick={() => onOpen(ticket)}
      className="p-3.5 space-y-2.5 cursor-pointer transition-colors hover:bg-slate-50/50"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-mono text-slate-400">{ticket.ticketId}</p>
          <p className="mt-0.5 truncate text-[13px] font-medium text-slate-900" title={ticket.subject}>
            {ticket.subject}
          </p>
        </div>
        <span
          className={`shrink-0 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${ticketStageColor(ticket.status)} whitespace-nowrap`}
        >
          {ticketStageLabel(ticket.status)}
        </span>
      </div>
      {about && (
        <p className="text-[11px] text-slate-500 truncate">
          About: {about}
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] text-slate-400 uppercase tracking-wide">Last update</p>
          <p className="text-[11px] text-slate-600 truncate">{formatDate(ticket.updatedAt || ticket.createdAt)}</p>
        </div>
        {isUnread && (
          <span className="shrink-0 flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white" aria-label="Unread">
            •
          </span>
        )}
      </div>
    </article>
  );
}

export default function SupportTicketsPage() {
  const { user, loading: authLoading } = useAuth();
  const mediaViewer = useChatMedia();
  const { ticketSeq, lastTicketId, markTicketRead, markReadByRef, markReadByTypes, ticketUnread, refreshTickets } = useUserAlerts();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [adAccounts, setAdAccounts] = useState([]);
  const selectedRef = useRef(null);
  useEffect(() => { selectedRef.current = selected; }, [selected]);

  const fetchThread = async (ticketId) => {
    const uid = user?.uid;
    if (!uid || !ticketId) return null;
    try {
      const res = await fetch(
        `/api/user/support-tickets?uid=${encodeURIComponent(uid)}&id=${encodeURIComponent(String(ticketId))}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (data.success && data.ticket) return data.ticket;
    } catch { /* ignore */ }
    return null;
  };

  const openTicketWithHistory = async (ticketId) => {
    if (!ticketId) return false;
    const full = await fetchThread(ticketId);
    if (full) {
      setReplyText("");
      markTicketRead(String(full._id));
      markReadByRef("ticket", String(full._id));
      setSelected({ ...full, unread: false });
      setTickets((prev) => {
        const exists = prev.some((t) => String(t._id) === String(full._id));
        if (exists) return prev.map((t) => (String(t._id) === String(full._id) ? { ...full, unread: false } : t));
        return [{ ...full, unread: false }, ...prev];
      });
      return true;
    }
    return false;
  };

  const loadTickets = async () => {
    if (!user?.uid) return;
    try {
      setError("");
      const res = await fetch(`/api/user/support-tickets?uid=${encodeURIComponent(user.uid)}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        const list = data.tickets || [];
        setTickets(list);
        try {
          const deep = window.sessionStorage.getItem("ab_highlight_ticket");
          if (deep) {
            window.sessionStorage.removeItem("ab_highlight_ticket");
            const opened = await openTicketWithHistory(deep);
            if (opened) return;
          }
        } catch { /* ignore */ }
        setSelected((prev) => {
          if (prev) {
            const row = list.find((t) => String(t._id) === String(prev._id));
            if (row) {
              const sameCount = (row.replies?.length || 0) === (prev.replies?.length || 0);
              if (sameCount) return { ...prev, ...row, replies: prev.replies };
              return prev;
            }
            return prev;
          }
          return prev;
        });
      } else {
        setError(data.message || "Failed to load tickets.");
      }
    } catch {
      setError("Failed to load tickets.");
    } finally {
      setLoading(false);
    }
  };

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (user?.uid) {
      loadTickets();
      authFetch(`/api/user/ad-accounts?uid=${encodeURIComponent(user.uid)}`, {}, user)
        .then((r) => r.json())
        .then((d) => { if (d.success) setAdAccounts(d.adAccounts || []); })
        .catch(() => {});
    } else if (!authLoading) {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, authLoading]);
  /* eslint-enable react-hooks/set-state-in-effect */

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (ticketSeq === 0) return;
    loadTickets();
    const openId = selectedRef.current?._id ? String(selectedRef.current._id) : null;
    const targetId = lastTicketId && (!openId || String(lastTicketId) === openId) ? String(lastTicketId) : openId;
    if (targetId) {
      (async () => {
        const full = await fetchThread(targetId);
        if (full && String(selectedRef.current?._id || "") === String(full._id)) {
          setSelected((prev) => {
            const prevCount = prev?.replies?.length || 0;
            const nextCount = full.replies?.length || 0;
            if (nextCount > prevCount || full.unread) {
              markTicketRead(String(full._id));
              markReadByRef("ticket", String(full._id));
            }
            return { ...full, unread: false };
          });
          setTickets((prev) => prev.map((t) => (String(t._id) === String(full._id) ? { ...full, unread: false } : t)));
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketSeq]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const openTicket = async (ticket) => {
    setSelected((prev) => {
      const prevReplies = prev && String(prev._id) === String(ticket?._id) ? prev.replies : undefined;
      return { ...ticket, replies: ticket?.replies ?? prevReplies };
    });
    setReplyText("");
    const full = await fetchThread(ticket?._id);
    if (full && String(selectedRef.current?._id || "") === String(full._id)) {
      markTicketRead(String(full._id));
      markReadByRef("ticket", String(full._id));
      setTickets((prev) => prev.map((t) => (String(t._id) === String(full._id) ? { ...full, unread: false } : t)));
      setSelected({ ...full, unread: false });
    } else if (ticket?._id && ticket.unread) {
      markTicketRead(String(ticket._id));
      markReadByRef("ticket", String(ticket._id));
      setTickets((prev) => prev.map((t) => (String(t._id) === String(ticket._id) ? { ...t, unread: false } : t)));
    }
  };

  const handleReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || !selected) return;
    setSendingReply(true);
    try {
      const res = await fetch("/api/user/support-tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selected._id,
          uid: user.uid,
          message: replyText.trim(),
          userName: user.displayName || user.email?.split("@")[0] || "You",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Failed to send reply.");
      setReplyText("");
      markReadByRef("ticket", String(data.ticket._id));
      setSelected({ ...data.ticket, unread: false });
      setTickets((prev) => prev.map((t) => (String(t._id) === String(data.ticket._id) ? { ...data.ticket, unread: false } : t)));
      Swal.fire({ icon: "success", title: "Reply Sent", timer: 1000, showConfirmButton: false });
    } catch (err) {
      Swal.fire("Error", err.message, "error");
    } finally {
      setSendingReply(false);
    }
  };

  const sortedTickets = [...tickets].sort((a, b) => {
    const au = a?.unread ? 1 : 0;
    const bu = b?.unread ? 1 : 0;
    if (au !== bu) return bu - au;
    return new Date(b?.updatedAt || b?.createdAt || 0) - new Date(a?.updatedAt || a?.createdAt || 0);
  });

  const totalPages = Math.max(1, Math.ceil(sortedTickets.length / ITEMS_PER_PAGE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedTickets = sortedTickets.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  const opened = tickets.length;
  const waiting = tickets.filter((t) => statusGroup(t.status) === "waiting").length;
  const inProgress = tickets.filter((t) => statusGroup(t.status) === "progress").length;
  const solved = tickets.filter((t) => statusGroup(t.status) === "solved").length;

  if (authLoading) return <div className="max-w-7xl mx-auto px-4 py-10 text-slate-600 font-medium">Loading...</div>;

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Support Tickets</h1>
        </div>
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="inline-flex items-center gap-1.5 w-full sm:w-auto justify-center sm:justify-start shrink-0 rounded-xl bg-[#F59E0B] px-4 sm:px-5 py-2 sm:py-2.5 text-sm font-semibold text-white hover:bg-[#D9910A] transition"
          >
            <Plus size={16} /> New Ticket
          </button>
        </div>
      </div>

      {/* Error banner — wrapping flex row; message wraps, Retry stays reachable */}
      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 sm:text-sm">
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button type="button" onClick={loadTickets}
            className="shrink-0 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
            Retry
          </button>
        </div>
      )}

      {/* Statistics — responsive KPI summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          { label: "Opened", count: opened, desc: "All time" },
          { label: "Waiting for you", count: waiting, desc: "Nothing needed" },
          { label: "In progress", count: inProgress, desc: "We're on it" },
          { label: "Solved", count: solved, desc: "Done" },
        ].map((s) => (
          <div key={s.label} className="min-w-0 rounded-xl sm:rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] sm:text-[13px] lg:text-sm font-semibold uppercase tracking-wider text-slate-500">{s.label}</p>
              <span className="flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600 shrink-0">
                <Plus size={18} className="w-5 h-5 sm:w-6 sm:h-6" />
              </span>
            </div>
            <p className="mt-2 sm:mt-3 text-base sm:text-xl lg:text-2xl font-bold text-slate-900 tabular-nums break-words">{s.count}</p>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">{s.desc}</p>
          </div>
        ))}
      </div>

      {/* Ticket list */}
      <section className="rounded-xl sm:rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {/* Mobile Compact Card View (< md) */}
        <div className="md:hidden divide-y divide-slate-100">
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => <SkeletonTicketCard key={i} />)
          ) : paginatedTickets.length === 0 ? (
            <div className="px-4 py-12 sm:px-6 sm:py-16 text-center">
              <p className="text-sm font-semibold text-slate-900">No tickets yet</p>
              <p className="mt-1 text-sm text-slate-500">Open a ticket whenever you need help and our team will reply here.</p>
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="mt-4 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus size={14} /> Open ticket
              </button>
            </div>
          ) : (
            paginatedTickets.map((t) => (
              <TicketCard key={t._id} ticket={t} onOpen={openTicket} />
            ))
          )}
        </div>

        {/* Tablet & Desktop Table View (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap shrink-0 min-w-[90px]">Ticket</th>
                <th className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500">Subject</th>
                <th className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500 shrink-0 min-w-[120px]">About</th>
                <th className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap shrink-0 min-w-[80px]">Status</th>
                <th className="px-4 sm:px-5 py-2.5 sm:py-3 text-left text-[11px] sm:text-xs font-bold uppercase tracking-wide text-slate-500 whitespace-nowrap shrink-0 min-w-[110px]">Last update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
              ) : paginatedTickets.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 sm:px-5 py-10">
                    <div className="mx-auto flex max-w-sm flex-col items-center text-center">
                      <p className="text-sm font-semibold text-slate-900">No tickets yet</p>
                      <p className="mt-1 text-sm text-slate-500">Open a ticket whenever you need help and our team will reply here.</p>
                      <button
                        type="button"
                        onClick={() => setShowForm(true)}
                        className="mt-4 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Plus size={14} /> Open ticket
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedTickets.map((t) => (
                  <tr
                    key={t._id}
                    onClick={() => openTicket(t)}
                    className="cursor-pointer transition-colors hover:bg-slate-50"
                  >
                    <td className="px-4 sm:px-5 py-2.5 sm:py-3 font-medium text-slate-900 whitespace-nowrap min-w-[90px]">{t.ticketId}</td>
                    <td className="px-4 sm:px-5 py-2.5 sm:py-3 text-slate-700">{t.subject}</td>
                    <td className="px-4 sm:px-5 py-2.5 sm:py-3 text-slate-600 break-words min-w-0">{t.adAccounts && t.adAccounts.length ? t.adAccounts.map((a) => a.name).filter(Boolean).join(", ") : t.adAccountName || "General"}</td>
                    <td className="px-4 sm:px-5 py-2.5 sm:py-3 shrink-0">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${ticketStageColor(t.status)} whitespace-nowrap`}>
                        {ticketStageLabel(t.status)}
                      </span>
                    </td>
                    <td className="px-4 sm:px-5 py-2.5 sm:py-3 text-slate-500 whitespace-nowrap min-w-[110px]">{formatDate(t.updatedAt || t.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {!loading && !error && totalPages > 1 && (
        <div className="border-t border-slate-100 px-4 sm:px-5 py-3 sm:py-3.5">
          <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
        </div>
      )}

      {/* Ticket detail */}
      {selected && (
        <div className="rounded-xl sm:rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-6">
          <div className="mb-3 sm:mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
            <h2 className="text-lg font-bold text-slate-900">{selected.subject}</h2>
            <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${ticketStageColor(selected.status)}`}>
              {ticketStageLabel(selected.status)}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mb-2.5 sm:mb-3">
            Ticket Id: {selected.ticketId} &middot; From: {selected.email} &middot; {formatDateTime(selected.createdAt)}
          </p>
          {((selected.adAccounts && selected.adAccounts.length) || selected.adAccountName) && (
            <p className="text-xs sm:text-sm text-amber-600 mb-2.5 sm:mb-3 font-medium">
              Ad Account: {(selected.adAccounts && selected.adAccounts.length
                ? selected.adAccounts.map((a) => a.name || a.metaAccountId).filter(Boolean).join(", ")
                : selected.adAccountName)}
            </p>
          )}
          <p className="text-sm text-slate-700 bg-slate-50 rounded-xl p-4 sm:p-5">{selected.message}</p>

          {Array.isArray(selected.attachments) && selected.attachments.length > 0 && (
            <div className="mt-3 sm:mt-4">
              <h3 className="text-sm font-semibold text-slate-700 mb-2.5 sm:mb-3">Attachments ({selected.attachments.length})</h3>
              <div className="flex flex-wrap gap-2">
                {selected.attachments.map((a) => {
                  const url = `/api/support-tickets/attachments?ticketId=${encodeURIComponent(selected._id)}&attachmentId=${encodeURIComponent(a.id)}&uid=${encodeURIComponent(user.uid)}`;
                  if (String(a.type || "").startsWith("image/")) {
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          const images = (selected.attachments || []).filter((item) => String(item.type || "").startsWith("image/"));
                          mediaViewer?.open(images.map((item) => ({
                            id: item.id,
                            name: item.name,
                            type: item.type,
                            url: `/api/support-tickets/attachments?ticketId=${encodeURIComponent(selected._id)}&attachmentId=${encodeURIComponent(item.id)}&uid=${encodeURIComponent(user.uid)}`,
                          })), images.findIndex((item) => item.id === a.id));
                        }}
                        className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt={a.name} className="h-20 w-20 sm:h-24 sm:w-24 object-cover" />
                      </button>
                    );
                  }
                  return (
                    <a
                      key={a.id}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 sm:px-4 py-2 sm:py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <span className="truncate">{a.name}</span>
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-4 sm:mt-5">
            <h3 className="text-sm font-semibold text-slate-700 mb-2.5 sm:mb-3">Replies ({selected.replies?.length || 0})</h3>
            {(!selected.replies || selected.replies.length === 0) ? (
              <p className="text-sm text-slate-400">No replies yet.</p>
            ) : (
              <div className="space-y-2 sm:space-y-3 max-h-60 sm:max-h-96 overflow-y-auto">
                {selected.replies.map((r, i) => (
                  <div key={i} className="rounded-xl bg-slate-50 p-3 sm:p-4">
                    <div className="flex items-center justify-between mb-1 sm:mb-1.5">
                      <span className="text-xs font-semibold text-slate-700">{r.by} <span className="text-slate-400 font-normal">({r.role})</span></span>
                      <span className="text-[11px] text-slate-400">{formatDateTime(r.createdAt)}</span>
                    </div>
                    <p className="text-sm text-slate-600">{r.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selected.status !== "closed" && (
            <form onSubmit={handleReply} className="mt-4 sm:mt-5 space-y-2 sm:space-y-3">
              <textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} rows={3} placeholder="Type your reply..." disabled={sendingReply}
                className="w-full rounded-xl border border-slate-200 px-4 sm:px-5 py-3 sm:py-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary" />
              <button type="submit" disabled={sendingReply || !replyText.trim()}
                className="w-full sm:w-auto rounded-xl bg-[#F59E0B] px-5 sm:px-6 py-2 sm:py-2.5 text-sm font-semibold text-white hover:bg-[#D9910A] transition disabled:opacity-50">
                {sendingReply ? "Sending..." : "Send Reply"}
              </button>
            </form>
          )}
        </div>
      )}

      <NewTicketModal
        open={showForm}
        onClose={() => setShowForm(false)}
        user={user}
        adAccounts={adAccounts}
        onCreated={(ticket) => {
          setTickets((prev) => [ticket, ...prev]);
          setSelected({ ...ticket, unread: false });
          setReplyText("");
          loadTickets();
        }}
      />

    </div>
  );
}
