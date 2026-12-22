"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Phone,
  Video,
  Search,
  User as UserIcon,
  Info,
  Menu,
  ArrowLeft,
  X,
  MessageCircle,
  MessageCirclePlus,
  Users,
  UsersRound,
  RefreshCw,
} from "lucide-react";
import Swal from "sweetalert2";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { useAdmin } from "../components/AdminProvider";
import { authFetch } from "@/lib/authFetch";
import { ROLE_LABELS } from "@/lib/rbacCatalog";
import { setActiveConversation } from "@/lib/activeChat";
import { HighlightedName } from "@/app/Component/UserIdentity";
import ChatMessageBubble from "@/app/Component/Chat/ChatMessageBubble";
import ChatComposer from "@/app/Component/Chat/ChatComposer";
import { useCentralCall } from "@/app/Component/Chat/CentralCallProvider";
import ChatParticipantAvatar from "@/app/Component/Chat/ChatParticipantAvatar";
import useSSE from "@/app/Component/Hooks/useSSE";
import useChatScroll from "@/app/Component/Hooks/useChatScroll";
import useChatPagination from "@/app/Component/Hooks/useChatPagination";
import ScrollToLatestButton from "@/app/Component/Chat/ScrollToLatestButton";
import ChatHistoryStatus from "@/app/Component/Chat/ChatHistoryStatus";
import ChatInfoPanel from "@/app/Component/Chat/ChatInfoPanel";
import ChatDateSeparator from "@/app/Component/Chat/ChatDateSeparator";
import { CHAT_PAGE_SIZE, dedupeMessages, mergeOlderMessages, upsertMessage } from "@/lib/chatPagination";
import NewCustomerChatModal from "./components/NewCustomerChatModal";
import InternalMessageBubble from "../internal-chat/components/InternalMessageBubble";
import InternalComposer from "../internal-chat/components/InternalComposer";
import NewChatModal from "../internal-chat/components/NewChatModal";
import GroupMembersModal from "../internal-chat/components/GroupMembersModal";
import CallHistoryPanel from "../internal-chat/components/CallHistoryPanel";

const LIST_REFRESH_MS = 120;
const CALL_CACHE_TTL_MS = 60_000;
const MESSAGE_CACHE_TTL_MS = 2 * 60_000;

function timeLabel(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function designationOf(person) {
  return person?.designation || ROLE_LABELS[person?.role] || String(person?.role || "Staff").replace(/_/g, " ");
}

function unreadOf(conv, uid) {
  if (typeof conv?.unread === "number") return conv.unread;
  if (!Array.isArray(conv?.unread)) return 0;
  const entry = conv.unread.find((u) => u?.uid === uid);
  return typeof entry?.count === "number" ? entry.count : 0;
}

function normalizeConv(conv, uid) {
  if (!conv) return conv;
  if (conv.type === "group") {
    const avatar = conv.avatarAttachmentId
      ? `/api/internal-chat/groups/${encodeURIComponent(conv.conversationId)}/photo?uid=${encodeURIComponent(uid || "")}`
      : null;
    return {
      ...conv,
      isGroup: true,
      peer: { uid: null, displayName: conv.name || "Group", role: "group", avatar },
      unread: unreadOf(conv, uid),
    };
  }
  const people = conv.people || [];
  const peer = people.find((p) => p.uid !== uid) || null;
  return {
    ...conv,
    peer: peer ? { ...peer, designation: designationOf(peer), online: conv.peer?.online ?? false } : null,
    unread: unreadOf(conv, uid),
  };
}

// Conversation item for internal chat (groups + 1:1 staff)
const InternalConversationItem = React.memo(function InternalConversationItem({ conv, active, online, onOpen }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(conv)}
      className={`flex w-full items-center gap-3 border-b border-slate-100 px-3 py-3 text-left transition hover:bg-slate-50 ${active ? "bg-orange-50" : ""}`}
    >
      {conv.isGroup ? (
        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-100 text-orange-700">
          <UsersRound size={18} aria-hidden="true" />
          <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white px-1 text-[9px] font-bold text-slate-600">
            {(conv.participants || []).length}
          </span>
        </span>
      ) : (
        <ChatParticipantAvatar person={conv.peer} online={online} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <HighlightedName name={conv.peer?.displayName || (conv.isGroup ? "Group" : "Colleague")} className="text-[13px] leading-5 max-w-[180px]" />
          <span className="shrink-0 text-[10px] text-slate-400">{conv.pending ? "Opening..." : timeLabel(conv.lastMessageAt)}</span>
        </span>
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-xs text-slate-500">{conv.pending ? "Preparing conversation" : (conv.lastMessage || "No messages yet")}</span>
          {conv.pending ? (
            <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-orange-300 border-t-orange-500" aria-label="Opening conversation" />
          ) : conv.unread > 0 ? (
            <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">
              {conv.unread > 99 ? "99+" : conv.unread}
            </span>
          ) : null}
        </span>
        <span className="block truncate text-[10px] text-slate-400">{conv.isGroup ? `${(conv.participants || []).length} members` : designationOf(conv.peer)}</span>
      </span>
    </button>
  );
});

// Shared CustomerInfoPanel (used by external chat)
function CustomerInfoPanel({ selectedConv, staffList, assignTo, setStatus }) {
  if (!selectedConv) return null;
  return (
    <>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900">Customer info</h3>
        <div className="mt-3 space-y-1 text-xs text-slate-600">
          <p><span className="font-semibold">Name:</span> {selectedConv.customerName}</p>
          <p><span className="font-semibold">Email:</span> {selectedConv.customerEmail}</p>
          <p><span className="font-semibold">Status:</span> {selectedConv.status}</p>
        </div>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900">Assignment</h3>
        <select value={selectedConv.assignedStaffId || ""} onChange={(event) => assignTo(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-sm">
          <option value="">Unassigned</option>
          {staffList.map((staff) => (
            <option key={staff.uid} value={staff.uid}>{staff.displayName} · {String(staff.role).replace(/_/g, " ")}</option>
          ))}
        </select>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => setStatus("open")} className="min-h-10 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">Reopen</button>
          <button type="button" onClick={() => setStatus("closed")} className="min-h-10 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">Close</button>
        </div>
      </div>
    </>
  );
}

export default function AdminChatPage() {
  const { user } = useAuth();
  const { profile } = useAdmin();
  const uid = user?.uid;
  const call = useCentralCall();

  // Mode: "external" (customer chat) | "internal" (staff chat)
  const [mode, setMode] = useState("external");

  // ========================
  // EXTERNAL CHAT STATE
  // ========================
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedConv, setSelectedConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState("");
  const searchRef = useRef("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [staffList, setStaffList] = useState([]);
  const [onlineMap, setOnlineMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [replyTo, setReplyTo] = useState(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const [newCustomerChatOpen, setNewCustomerChatOpen] = useState(false);
  const listRef = useRef(null);
  const highlightTimerRef = useRef(null);
  const messagesRef = useRef(messages);
  const replyToRef = useRef(replyTo);
  const convIdRef = useRef(null);
  const selectedConvRef = useRef(null);
  const pendingPayloadRef = useRef(new Map());
  const messageCacheRef = useRef(new Map());
  const refreshTimerRef = useRef(null);
  const openSeqRef = useRef(0);

  // ========================
  // INTERNAL CHAT STATE
  // ========================
  const [internalConversations, setInternalConversations] = useState([]);
  const [internalSelected, setInternalSelected] = useState(null);
  const [internalMessages, setInternalMessages] = useState([]);
  const [internalCalls, setInternalCalls] = useState([]);
  const [internalSearch, setInternalSearch] = useState("");
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [groupModal, setGroupModal] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [loadingCalls, setLoadingCalls] = useState(false);
  const [internalError, setInternalError] = useState("");
  const [typingPeer, setTypingPeer] = useState(false);
  const [internalOnlineMap, setInternalOnlineMap] = useState({});
  const [internalReplyTo, setInternalReplyTo] = useState(null);
  const [internalInfoOpen, setInternalInfoOpen] = useState(false);
  const [internalHighlightedMessageId, setInternalHighlightedMessageId] = useState(null);

  const internalListRef = useRef(null);
  const internalMessagesRef = useRef(internalMessages);
  const internalReplyToRef = useRef(internalReplyTo);
  const internalHighlightTimerRef = useRef(null);
  const internalSearchRef = useRef("");
  const internalSelectedRef = useRef(null);
  const internalActiveIdRef = useRef(null);
  const internalConversationsRef = useRef([]);
  const internalOnlineRef = useRef({});
  const internalTypingTimeoutRef = useRef(null);
  const internalListLoadedRef = useRef(false);
  const internalRefreshTimerRef = useRef(null);
  const internalOpenSeqRef = useRef(0);

  const internalMessageCacheRef = useRef(new Map());
  const internalCallsCacheRef = useRef(new Map());
  const internalPendingPayloadRef = useRef(new Map());
  const internalPendingConvRef = useRef(new Map());

  // ========================
  // SHARED HELPERS
  // ========================
  useEffect(() => { searchRef.current = search; }, [search]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { replyToRef.current = replyTo; }, [replyTo]);

  useEffect(() => { internalSearchRef.current = internalSearch; }, [internalSearch]);
  useEffect(() => { internalMessagesRef.current = internalMessages; }, [internalMessages]);
  useEffect(() => { internalReplyToRef.current = internalReplyTo; }, [internalReplyTo]);
  useEffect(() => { internalConversationsRef.current = internalConversations; }, [internalConversations]);
  useEffect(() => { internalOnlineRef.current = internalOnlineMap; }, [internalOnlineMap]);
  useEffect(() => { internalSelectedRef.current = internalSelected; }, [internalSelected]);

  useEffect(() => {
    setActiveConversation(selectedConv?.pending ? null : selectedConv?.conversationId || null, "customer");
    return () => setActiveConversation(null, null);
  }, [selectedConv?.conversationId, selectedConv?.pending]);

  useEffect(() => {
    setActiveConversation(internalSelected?.pending ? null : internalSelected?.conversationId, "internal");
    return () => setActiveConversation(null, null);
  }, [internalSelected?.conversationId, internalSelected?.pending]);

  // ========================
  // EXTERNAL CHAT FUNCTIONS
  // ========================
  const fetchPage = useCallback(async ({ before, limit }) => {
    const cid = convIdRef.current;
    if (!uid || !cid) return { messages: [], hasMore: false, nextCursor: null };
    const url = `/api/admin/chat/messages?uid=${encodeURIComponent(uid)}&conversationId=${encodeURIComponent(cid)}&limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ""}`;
    const res = await fetch(url);
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || "Could not load messages");
    return data;
  }, [uid]);

  const {
    hasOlder,
    loadingOlder,
    applyPage,
    loadOlder,
    restorePage,
    getState,
  } = useChatPagination({ key: selectedId, fetchPage, enabled: Boolean(uid) });

  const handleLoadOlder = useCallback(async () => {
    const older = await loadOlder();
    if (!older?.length) return;
    setMessages((prev) => {
      const merged = mergeOlderMessages(prev, older);
      const cid = convIdRef.current;
      if (cid) messageCacheRef.current.set(cid, { ...getState(), messages: merged, at: Date.now() });
      return merged;
    });
  }, [loadOlder, getState]);

  const {
    showScrollToLatest,
    handleScroll,
    scrollToLatest,
    pinToBottom,
    bottomRef,
    listRefCallback,
  } = useChatScroll({
    listRef,
    messages,
    conversationKey: selectedId,
    loading,
    onLoadOlder: handleLoadOlder,
    hasOlder,
    loadingOlder,
  });

  const fetchConversations = useCallback(async () => {
    if (!uid) return;
    try {
      const url = `/api/admin/chat/conversations?uid=${encodeURIComponent(uid)}&status=${encodeURIComponent(statusFilter)}&search=${encodeURIComponent(searchRef.current)}&limit=50`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) setConversations(data.items || []);
    } catch {}
  }, [uid, statusFilter]);

  const fetchStaff = useCallback(async () => {
    if (!uid) return;
    try {
      const res = await fetch(`/api/admin/chat/staff?uid=${encodeURIComponent(uid)}`);
      const data = await res.json();
      if (data.success) setStaffList(data.staff || []);
    } catch {}
  }, [uid]);

  const scheduleListRefresh = useCallback(() => {
    if (refreshTimerRef.current) return;
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      fetchConversations();
    }, 120);
  }, [fetchConversations]);

  const openConversation = useCallback(async (conv) => {
    if (!uid || !conv?.conversationId) return;
    const cid = conv.conversationId;
    const seq = ++openSeqRef.current;
    setSelectedId(cid);
    setSelectedConv(conv);
    setReplyTo(null);
    setInfoOpen(false);
    selectedConvRef.current = conv;
    convIdRef.current = cid;
    const cached = messageCacheRef.current.get(cid);
    setMessages(cached ? cached.messages : []);
    restorePage(cached ? { cursor: cached.cursor, hasMore: cached.hasOlder } : {});
    setLoading(!cached);
    try {
      const res = await fetch(`/api/admin/chat/messages?uid=${encodeURIComponent(uid)}&conversationId=${encodeURIComponent(cid)}&limit=${CHAT_PAGE_SIZE}`);
      const data = await res.json();
      if (seq !== openSeqRef.current) return;
      const list = data.success ? applyPage(data) : [];
      const state = data.success ? getState() : { cursor: null, hasOlder: false };
      messageCacheRef.current.set(cid, { ...state, messages: list, at: Date.now() });
      setMessages(list);
      fetch(`/api/admin/chat/read`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uid, conversationId: cid }) }).catch(() => {});
    } catch {}
    finally { if (seq === openSeqRef.current) setLoading(false); }
    scheduleListRefresh();
  }, [uid, scheduleListRefresh, applyPage, restorePage, getState]);

  const startCustomerConversation = useCallback(async (customer) => {
    if (!uid || !customer?.uid) return;
    const customerUid = customer.uid;
    if (customerUid === uid) return;

    const existing = conversations.find((c) => c.customerId === customerUid);
    if (existing) {
      openConversation(existing);
      return;
    }

    const temp = {
      conversationId: `temp_${customerUid}`,
      pending: true,
      customerId: customerUid,
      customerName: customer.displayName,
      customerEmail: customer.email,
      customerAvatar: customer.avatar,
      customerOnline: customer.online,
      assignedStaffId: uid,
      assignedStaffName: user?.displayName || user?.email || "You",
      status: "open",
      lastMessage: "",
      lastMessageAt: new Date().toISOString(),
      unreadForStaff: 0,
    };
    setConversations((prev) => [temp, ...prev]);
    openConversation(temp);

    try {
      const data = await authFetch("/api/admin/chat/conversations", {
        method: "POST",
        body: JSON.stringify({ uid, customerId: customerUid, customerName: customer.displayName, customerEmail: customer.email }),
      }, user);
      if (!data.success) throw new Error(data.message || "Could not create conversation");
      const real = data.conversation;
      setConversations((prev) => [
        real,
        ...prev.filter((c) => c.conversationId !== temp.conversationId && c.conversationId !== real.conversationId),
      ]);
      if (convIdRef.current === temp.conversationId || convIdRef.current === real.conversationId) {
        openConversation(real);
      }
    } catch (err) {
      setConversations((prev) => prev.filter((c) => c.conversationId !== temp.conversationId));
      if (convIdRef.current === temp.conversationId) {
        convIdRef.current = null;
        selectedConvRef.current = null;
        setSelectedId(null);
        setSelectedConv(null);
        setMessages([]);
      }
      Swal.fire({ toast: true, position: "top-end", icon: "error", title: err.message || "Could not start conversation", timer: 4000, showConfirmButton: false });
    }
  }, [uid, user, conversations, openConversation]);

  const handleSend = useCallback(async (payload) => {
    if (!uid || !selectedConvRef.current) throw new Error("No conversation selected");
    const clientId = payload.clientId || `c_${uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const temp = {
      messageId: `tmp_${clientId}`,
      clientId,
      conversationId: selectedConvRef.current.conversationId,
      senderId: uid,
      senderNameSnapshot: user?.displayName || user?.email || "Staff",
      messageType: payload.messageType || "text",
      content: payload.content || "",
      attachments: payload.attachments || [],
      voiceMetadata: payload.voiceMetadata || null,
      replyTo: payload.replyToMessageId
        ? messagesRef.current.find((message) => message.messageId === payload.replyToMessageId) || replyToRef.current
        : null,
      readBy: [uid],
      createdAt: new Date().toISOString(),
      status: "sending",
    };
    pendingPayloadRef.current.set(clientId, payload);
    pinToBottom();
    setMessages((prev) => [...prev, temp]);
    try {
      const res = await fetch("/api/admin/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, conversationId: selectedConvRef.current.conversationId, ...payload, clientId }),
      });
      const data = await res.json();
      if (!data.success || !data.message) throw new Error(data.message || "Could not send message");
      pendingPayloadRef.current.delete(clientId);
      setMessages((prev) => prev.map((m) => m.clientId === clientId ? { ...data.message, status: "sent" } : m));
      scheduleListRefresh();
      return data.message;
    } catch (err) {
      setMessages((prev) => prev.map((m) => m.clientId === clientId ? { ...m, status: "failed" } : m));
      throw err;
    }
  }, [uid, user, scheduleListRefresh, pinToBottom]);

  const reactToMessage = useCallback(async (message, emoji) => {
    if (!uid || !convIdRef.current || !message?.messageId) return;
    const current = messagesRef.current.find((m) => m.messageId === message.messageId)?.reactions || [];
    const mine = current.find((r) => r.uid === uid && r.emoji === emoji);
    const optimistic = mine
      ? current.filter((r) => r !== mine)
      : [...current, { uid, emoji, at: new Date().toISOString() }];
    setMessages((prev) => prev.map((m) => m.messageId === message.messageId ? { ...m, reactions: optimistic } : m));
    try {
      const res = await fetch("/api/user/chat/reactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, conversationId: convIdRef.current, messageId: message.messageId, emoji }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || "Could not save reaction");
      setMessages((prev) => prev.map((m) => m.messageId === message.messageId ? { ...m, reactions: data.reactions || [] } : m));
    } catch {
      setMessages((prev) => prev.map((m) => m.messageId === message.messageId ? { ...m, reactions: current } : m));
    }
  }, [uid]);

  const retryMessage = useCallback((message) => {
    const payload = pendingPayloadRef.current.get(message.clientId);
    if (!payload) return;
    setMessages((prev) => prev.map((m) => m.clientId === message.clientId ? { ...m, status: "sending" } : m));
    handleSend({ ...payload, clientId: message.clientId }).catch(() => {});
  }, [handleSend]);

  const jumpToMessage = useCallback(async (messageId) => {
    const findTarget = () => Array.from(listRef.current?.querySelectorAll("[data-message-id]") || [])
      .find((element) => element.dataset.messageId === messageId);
    let target = findTarget();
    while (!target) {
      const older = await loadOlder();
      if (!older?.length) break;
      setMessages((prev) => mergeOlderMessages(prev, older));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      target = findTarget();
    }
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(messageId);
    clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightedMessageId(null), 1400);
  }, [loadOlder]);

  const fetchSharedPage = useCallback(async ({ kind, before, limit }) => {
    const params = new URLSearchParams({ uid, conversationId: selectedId, kind, limit: String(limit) });
    if (before) params.set("before", before);
    const response = await fetch(`/api/admin/chat/shared?${params}`);
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message || "Could not load shared items.");
    return data;
  }, [uid, selectedId]);

  const getAttachmentUrl = useCallback((attachment) =>
    `/api/user/chat/attachments?attachmentId=${encodeURIComponent(attachment?.id || "")}&uid=${encodeURIComponent(uid || "")}`,
  [uid]);

  useEffect(() => () => clearTimeout(highlightTimerRef.current), []);

  useEffect(() => {
    if (!detailsOpen && !listOpen) return;
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setDetailsOpen(false);
      setListOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [detailsOpen, listOpen]);

  const assignTo = async (staffUid) => {
    if (!uid || !selectedConv) return;
    const staff = staffList.find((s) => s.uid === staffUid);
    await fetch(`/api/admin/chat/conversations/${selectedConv.conversationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid, action: "assign", assignedStaffId: staffUid, assignedStaffName: staff?.displayName || null }),
    });
    setSelectedConv((prev) => prev ? { ...prev, assignedStaffId: staffUid, assignedStaffName: staff?.displayName } : prev);
    fetchConversations();
  };

  const setStatus = async (status) => {
    if (!uid || !selectedConv) return;
    await fetch(`/api/admin/chat/conversations/${selectedConv.conversationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid, action: "status", status }),
    });
    setSelectedConv((prev) => prev ? { ...prev, status } : prev);
    fetchConversations();
  };

  const startCall = (callType = "voice") => {
    if (!selectedConv) return;
    call?.startCall({
      conversationId: selectedConv.conversationId,
      targetUid: selectedConv.customerId,
      targetName: selectedConv.customerName || selectedConv.customerEmail || "Customer",
      targetAvatar: selectedConv.customerAvatar || "",
      callType,
      system: "customer",
    });
  };

  const selectedCustomerOnline = selectedConv
    ? onlineMap[selectedConv.customerId] ?? selectedConv.customerOnline
    : false;

  // ========================
  // INTERNAL CHAT FUNCTIONS
  // ========================
  const internalApi = useCallback(async (url, options = {}) => {
    const res = await authFetch(url, options, user);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || "Request failed");
    return data;
  }, [user]);

  const internalFetchPage = useCallback(async ({ before, limit }) => {
    const cid = internalActiveIdRef.current;
    if (!cid) return { messages: [], hasMore: false, nextCursor: null };
    const url = `/api/internal-chat/conversations/${encodeURIComponent(cid)}/messages?limit=${limit}${before ? `&before=${encodeURIComponent(before)}` : ""}`;
    return internalApi(url);
  }, [internalApi]);

  const {
    hasOlder: internalHasOlder,
    loadingOlder: internalLoadingOlder,
    applyPage: internalApplyPage,
    loadOlder: internalLoadOlder,
    restorePage: internalRestorePage,
    getState: internalGetState,
  } = useChatPagination({ key: internalSelected?.conversationId, fetchPage: internalFetchPage, enabled: Boolean(uid) });

  const internalHandleLoadOlder = useCallback(async () => {
    const older = await internalLoadOlder();
    if (!older?.length) return;
    setInternalMessages((prev) => {
      const merged = mergeOlderMessages(prev, older);
      const cid = internalActiveIdRef.current;
      if (cid) internalMessageCacheRef.current.set(cid, { ...internalGetState(), messages: merged, at: Date.now() });
      return merged;
    });
  }, [internalLoadOlder, internalGetState]);

  const {
    showScrollToLatest: internalShowScrollToLatest,
    handleScroll: internalHandleScroll,
    scrollToLatest: internalScrollToLatest,
    pinToBottom: internalPinToBottom,
    bottomRef: internalBottomRef,
    listRefCallback: internalListRefCallback,
  } = useChatScroll({
    listRef: internalListRef,
    messages: internalMessages,
    conversationKey: internalSelected?.conversationId,
    loading: loadingThread,
    activityKey: typingPeer,
    onLoadOlder: internalHandleLoadOlder,
    hasOlder: internalHasOlder,
    loadingOlder: internalLoadingOlder,
  });

  const loadInternalConversations = useCallback(async () => {
    if (!uid) return;
    if (!internalListLoadedRef.current) setLoadingList(true);
    try {
      const data = await internalApi(`/api/internal-chat/conversations?search=${encodeURIComponent(internalSearchRef.current)}&limit=50`);
      const fresh = (data.items || []).map((c) => normalizeConv(c, uid));
      setInternalConversations((prev) => {
        const pending = prev.filter((c) => c.pending && !fresh.some((f) => f.conversationId === c.conversationId));
        return [...fresh, ...pending];
      });
      setInternalError("");
    } catch (err) {
      setInternalError(err.message || "Could not load conversations");
    } finally {
      internalListLoadedRef.current = true;
      setLoadingList(false);
    }
  }, [internalApi, uid]);

  const internalScheduleListRefresh = useCallback(() => {
    if (internalRefreshTimerRef.current) return;
    internalRefreshTimerRef.current = setTimeout(() => {
      internalRefreshTimerRef.current = null;
      loadInternalConversations();
    }, LIST_REFRESH_MS);
  }, [loadInternalConversations]);

  const loadInternalCalls = useCallback(async (conversationId, force = false) => {
    if (!conversationId) return;
    const cached = internalCallsCacheRef.current.get(conversationId);
    if (!force && cached && Date.now() - cached.at < CALL_CACHE_TTL_MS) {
      setInternalCalls(cached.calls);
      return;
    }
    setLoadingCalls(true);
    try {
      const data = await internalApi(`/api/internal-chat/calls?conversationId=${encodeURIComponent(conversationId)}&limit=30`);
      const list = data.calls || [];
      internalCallsCacheRef.current.set(conversationId, { calls: list, at: Date.now() });
      if (internalActiveIdRef.current === conversationId) setInternalCalls(list);
    } catch {
      if (internalActiveIdRef.current === conversationId) setInternalCalls([]);
    } finally {
      setLoadingCalls(false);
    }
  }, [internalApi]);

  const internalOpenConversation = useCallback(async (conv, { markRead = true, force = false } = {}) => {
    if (!conv?.conversationId) return;
    const cid = conv.conversationId;
    const seq = ++internalOpenSeqRef.current;
    internalActiveIdRef.current = cid;
    internalSelectedRef.current = conv;
    setInternalSelected(conv);
    setInternalReplyTo(null);
    setInternalInfoOpen(false);
    setTypingPeer(false);
    internalPinToBottom();

    const cached = !force ? internalMessageCacheRef.current.get(cid) : null;
    const hasCache = cached && Date.now() - cached.at < MESSAGE_CACHE_TTL_MS;
    setInternalMessages(hasCache ? cached.messages : []);
    internalRestorePage(hasCache ? { cursor: cached.cursor, hasMore: cached.hasOlder } : {});
    setLoadingThread(!hasCache && !conv.pending);
    const cachedCalls = internalCallsCacheRef.current.get(cid);
    setInternalCalls(cachedCalls && Date.now() - cachedCalls.at < CALL_CACHE_TTL_MS ? cachedCalls.calls : []);
    if (!cachedCalls || Date.now() - cachedCalls.at >= CALL_CACHE_TTL_MS) loadInternalCalls(cid);

    try {
      const data = await internalApi(`/api/internal-chat/conversations/${encodeURIComponent(cid)}/messages?limit=${CHAT_PAGE_SIZE}`);
      if (seq !== internalOpenSeqRef.current) return;
      const list = internalApplyPage(data);
      internalMessageCacheRef.current.set(cid, { ...internalGetState(), messages: list, at: Date.now() });
      setInternalMessages(list);
      setLoadingThread(false);
    } catch (err) {
      if (seq === internalOpenSeqRef.current) setInternalError(err.message || "Could not load messages");
    } finally {
      if (seq === internalOpenSeqRef.current) setLoadingThread(false);
    }
    if (markRead && !conv.pending) {
      internalApi("/api/internal-chat/read", { method: "POST", body: JSON.stringify({ conversationId: cid }) }).catch(() => {});
    }
    internalScheduleListRefresh();
  }, [internalApi, loadInternalCalls, internalScheduleListRefresh, internalPinToBottom, internalApplyPage, internalRestorePage, internalGetState]);

  const internalJumpToMessage = useCallback(async (messageId) => {
    const findTarget = () => Array.from(internalListRef.current?.querySelectorAll("[data-message-id]") || [])
      .find((element) => element.dataset.messageId === messageId);
    let target = findTarget();
    while (!target) {
      const older = await internalLoadOlder();
      if (!older?.length) break;
      setInternalMessages((prev) => mergeOlderMessages(prev, older));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      target = findTarget();
    }
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setInternalHighlightedMessageId(messageId);
    clearTimeout(internalHighlightTimerRef.current);
    internalHighlightTimerRef.current = setTimeout(() => setInternalHighlightedMessageId(null), 1400);
  }, [internalLoadOlder]);

  const internalFetchSharedPage = useCallback(async ({ kind, before, limit }) => {
    const params = new URLSearchParams({ kind, limit: String(limit) });
    if (before) params.set("before", before);
    const data = await internalApi(`/api/internal-chat/conversations/${encodeURIComponent(internalSelected?.conversationId || "")}/shared?${params}`);
    return data;
  }, [internalApi, internalSelected?.conversationId]);

  const internalGetAttachmentUrl = useCallback((attachment) =>
    `/api/internal-chat/attachments?attachmentId=${encodeURIComponent(attachment?.id || "")}&conversationId=${encodeURIComponent(internalSelected?.conversationId || "")}&uid=${encodeURIComponent(uid || "")}`,
  [internalSelected?.conversationId, uid]);

  useEffect(() => {
    const cid = internalActiveIdRef.current;
    if (cid) {
      const cached = internalMessageCacheRef.current.get(cid);
      internalMessageCacheRef.current.set(cid, { ...cached, messages: internalMessages, at: Date.now() });
    }
  }, [internalMessages]);

  useEffect(() => {
    const timer = setTimeout(loadInternalConversations, 300);
    return () => clearTimeout(timer);
  }, [loadInternalConversations, internalSearch]);

  useEffect(() => () => {
    clearTimeout(internalTypingTimeoutRef.current);
    clearTimeout(internalRefreshTimerRef.current);
    clearTimeout(internalHighlightTimerRef.current);
  }, []);

  const internalRefreshActiveMessages = useCallback(async () => {
    const cid = internalActiveIdRef.current;
    if (!cid) return;
    try {
      const data = await internalApi(`/api/internal-chat/conversations/${encodeURIComponent(cid)}/messages?limit=${CHAT_PAGE_SIZE}`);
      const fresh = internalApplyPage(data);
      setInternalMessages((prev) => {
        const freshKeys = new Set(fresh.map((m) => m.clientId || m.messageId));
        const pendingOnly = prev.filter((m) =>
          m.status && m.messageId?.startsWith("tmp_") && !freshKeys.has(m.clientId || m.messageId));
        const oldestFresh = fresh[0]?.createdAt;
        const earlier = oldestFresh
          ? prev.filter((m) => new Date(m.createdAt) < new Date(oldestFresh))
          : [];
        return dedupeMessages([...earlier, ...fresh, ...pendingOnly])
          .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      });
    } catch {}
  }, [internalApi, internalApplyPage]);

  // ========================
  // INITIAL LOAD & SSE
  // ========================
  useEffect(() => {
    if (!uid) return;
    const t = setTimeout(() => { fetchConversations(); fetchStaff(); loadInternalConversations(); }, 0);
    return () => clearTimeout(t);
  }, [uid, statusFilter, fetchConversations, fetchStaff, loadInternalConversations]);

  useEffect(() => {
    if (!uid) return;
    const t = setTimeout(fetchConversations, 300);
    return () => clearTimeout(t);
  }, [search, fetchConversations, uid]);

  // External chat SSE
  useSSE({
    uid,
    channels: [],
    onEvent: (type, data) => {
      if (type === "internal:presence" && data?.uid) {
        setOnlineMap((prev) => ({ ...prev, [data.uid]: Boolean(data.online) }));
        setInternalOnlineMap((prev) => ({ ...prev, [data.uid]: Boolean(data.online) }));
      }
      if (type === "chat:message" && data?.message) {
        const cid = data.conversationId || data.message.conversationId;
        if (cid === convIdRef.current) {
          setMessages((prev) => upsertMessage(prev, { ...data.message, status: "sent" }));
        }
        scheduleListRefresh();
        if (data?.conversation) {
          setSelectedConv((prev) => prev?.conversationId === data.conversation.conversationId
            ? {
                ...data.conversation,
                customerAvatar: prev.customerAvatar,
                customerOnline: onlineMap[data.conversation.customerId] ?? prev.customerOnline,
              }
            : prev);
        }
      }
      if (type === "chat:reaction" && data?.messageId) {
        setMessages((prev) => prev.map((message) => message.messageId === data.messageId
          ? { ...message, reactions: data.reactions || [] }
          : message));
      }
      if (type === "chat:read") scheduleListRefresh();
    },
    onReconnect: () => {
      setOnlineMap({});
      setInternalOnlineMap({});
      fetchConversations();
      loadInternalConversations();
      if (convIdRef.current) openConversation(selectedConvRef.current || { conversationId: convIdRef.current });
      if (internalActiveIdRef.current) internalRefreshActiveMessages();
    },
  });

  // Internal chat SSE
  useSSE({
    uid,
    channels: [],
    onEvent: (type, data) => {
      if (type === "internal:presence" && data?.uid) {
        setInternalOnlineMap((prev) => ({ ...prev, [data.uid]: Boolean(data.online) }));
        setOnlineMap((prev) => ({ ...prev, [data.uid]: Boolean(data.online) }));
      }
      if (type === "internal:conversation" && data?.conversation) {
        const normalized = normalizeConv(data.conversation, uid);
        setInternalConversations((prev) => prev.some((c) => c.conversationId === normalized.conversationId) ? prev : [normalized, ...prev]);
      }
      if (type === "internal:message" && data?.message) {
        if (data.conversationId === internalActiveIdRef.current) {
          setInternalMessages((prev) => upsertMessage(prev, { ...data.message, status: "sent" }));
        }
        internalScheduleListRefresh();
        if (data.message.messageType === "call_event") loadInternalCalls(data.conversationId, true);
      }
      if (type === "internal:read" && data?.uid) {
        setInternalMessages((prev) => prev.map((m) => m.senderId === data.uid && !(m.readBy || []).includes(data.uid)
          ? { ...m, readBy: [...(m.readBy || []), data.uid] }
          : m));
        internalScheduleListRefresh();
      }
      if (type === "internal:typing" && data?.conversationId === internalActiveIdRef.current && data.uid !== uid) {
        setTypingPeer(Boolean(data.typing));
        clearTimeout(internalTypingTimeoutRef.current);
        if (data.typing) internalTypingTimeoutRef.current = setTimeout(() => setTypingPeer(false), 3000);
      }
      if (type === "internal:call") {
        internalScheduleListRefresh();
        if (data?.conversationId === internalActiveIdRef.current) loadInternalCalls(data.conversationId, true);
      }
      if (type === "internal:reaction" && data?.messageId) {
        setInternalMessages((prev) => prev.map((message) => message.messageId === data.messageId
          ? { ...message, reactions: data.reactions || [] }
          : message));
      }
      if (type === "internal:group" && data?.conversationId) {
        if (["deleted", "deleted-for-me", "member-removed", "member-left"].includes(data.action)) {
          const removedUid = data.removedUid || data.byUid;
          if (data.action === "deleted-for-me" || data.action === "deleted") {
            setInternalConversations((prev) => prev.filter((c) => c.conversationId !== data.conversationId));
            if (internalActiveIdRef.current === data.conversationId) {
              internalActiveIdRef.current = null;
              internalSelectedRef.current = null;
              setInternalSelected(null);
              setInternalMessages([]);
            }
          } else if (removedUid === uid && internalActiveIdRef.current === data.conversationId) {
            internalActiveIdRef.current = null;
            internalSelectedRef.current = null;
            setInternalSelected(null);
            setInternalMessages([]);
          }
        } else if (data.conversation) {
          const normalized = normalizeConv(data.conversation, uid);
          setInternalConversations((prev) => prev.some((c) => c.conversationId === normalized.conversationId)
            ? prev.map((c) => c.conversationId === normalized.conversationId ? normalized : c)
            : [normalized, ...prev]);
          if (internalActiveIdRef.current === normalized.conversationId) {
            internalSelectedRef.current = normalized;
            setInternalSelected(normalized);
          }
        }
        internalScheduleListRefresh();
      }
    },
    onReconnect: () => {
      setInternalOnlineMap({});
      setOnlineMap({});
      loadInternalConversations();
      internalRefreshActiveMessages();
      if (internalActiveIdRef.current) loadInternalCalls(internalActiveIdRef.current, true);
    },
  });

  // ========================
  // INTERNAL CHAT HELPERS
  // ========================
  const startInternalConversation = useCallback((peerInput) => {
    const peer = typeof peerInput === "string"
      ? { uid: peerInput, displayName: "User", role: "staff" }
      : (peerInput || {});
    const peerUid = peer.uid;
    if (!peerUid || peerUid === uid) return Promise.resolve(null);

    if (internalPendingConvRef.current.has(peerUid)) return internalPendingConvRef.current.get(peerUid);

    const existing = internalConversationsRef.current.find((c) => c.peer?.uid === peerUid && !c.pending);
    if (existing) {
      internalOpenConversation(existing);
      return Promise.resolve(existing);
    }

    const self = {
      uid,
      displayName: user?.displayName || user?.email || "You",
      email: user?.email || "",
      role: "staff",
      avatar: user?.photoURL || null,
    };
    const peerSnapshot = { ...peer, designation: designationOf(peer) };
    const temp = {
      conversationId: `temp_${peerUid}`,
      pending: true,
      participants: [uid, peerUid],
      people: [self, peer],
      peer: peerSnapshot,
      unread: 0,
      lastMessage: "",
      lastMessageAt: new Date().toISOString(),
    };
    setInternalConversations((prev) => [temp, ...prev.filter((c) => c.conversationId !== temp.conversationId)]);
    internalOpenConversation(temp);

    const promise = (async () => {
      try {
        const data = await internalApi("/api/internal-chat/conversations", {
          method: "POST",
          body: JSON.stringify({ peerUid }),
        });
        const real = normalizeConv(data.conversation, uid);
        const cached = internalMessageCacheRef.current.get(temp.conversationId);
        if (cached) internalMessageCacheRef.current.set(real.conversationId, cached);
        setInternalConversations((prev) => [
          real,
          ...prev.filter((c) => c.conversationId !== temp.conversationId && c.conversationId !== real.conversationId),
        ]);
        if (internalActiveIdRef.current === temp.conversationId || internalActiveIdRef.current === real.conversationId) {
          internalOpenConversation(real);
        }
        return real;
      } catch (err) {
        setInternalConversations((prev) => prev.filter((c) => c.conversationId !== temp.conversationId));
        if (internalActiveIdRef.current === temp.conversationId) {
          internalActiveIdRef.current = null;
          internalSelectedRef.current = null;
          setInternalSelected(null);
          setInternalMessages([]);
        }
        Swal.fire({
          toast: true, position: "top-end", icon: "error",
          title: err.message || "Could not open conversation", timer: 4000, showConfirmButton: false,
        });
        throw err;
      } finally {
        internalPendingConvRef.current.delete(peerUid);
      }
    })();
    internalPendingConvRef.current.set(peerUid, promise);
    return promise;
  }, [internalApi, internalOpenConversation, uid, user]);

  const internalSendMessage = useCallback(async (payload) => {
    const conv = internalSelectedRef.current;
    if (!conv || conv.pending) throw new Error("Conversation is still opening");
    const clientId = payload.clientId || `c_${uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const temp = {
      messageId: `tmp_${clientId}`,
      clientId,
      conversationId: conv.conversationId,
      senderId: uid,
      senderNameSnapshot: user?.displayName || user?.email || "You",
      senderAvatar: user?.photoURL || null,
      messageType: payload.messageType || "text",
      content: payload.content || "",
      attachments: payload.attachments || [],
      voiceMetadata: payload.voiceMetadata || null,
      replyTo: payload.replyToMessageId
        ? internalMessagesRef.current.find((message) => message.messageId === payload.replyToMessageId) || internalReplyToRef.current
        : null,
      readBy: [uid],
      createdAt: new Date().toISOString(),
      status: "sending",
    };
    internalPendingPayloadRef.current.set(clientId, payload);
    internalPinToBottom();
    setInternalMessages((prev) => [...prev, temp]);
    internalScheduleListRefresh();

    try {
      const data = await internalApi("/api/internal-chat/messages", {
        method: "POST",
        body: JSON.stringify({ conversationId: conv.conversationId, ...payload, clientId }),
      });
      internalPendingPayloadRef.current.delete(clientId);
      setInternalMessages((prev) => prev.map((m) => m.clientId === clientId
        ? { ...data.message, status: "sent" }
        : m));
      internalScheduleListRefresh();
      return data.message;
    } catch (err) {
      setInternalMessages((prev) => prev.map((m) => m.clientId === clientId
        ? { ...m, status: "failed", error: err.message }
        : m));
      throw err;
    }
  }, [internalApi, internalScheduleListRefresh, uid, user, internalPinToBottom]);

  const internalRetryMessage = useCallback((message) => {
    const payload = internalPendingPayloadRef.current.get(message.clientId);
    if (!payload) return;
    setInternalMessages((prev) => prev.map((m) => m.clientId === message.clientId ? { ...m, status: "sending" } : m));
    internalSendMessage({ ...payload, clientId: message.clientId }).catch(() => {});
  }, [internalSendMessage]);

  const internalReactToMessage = useCallback(async (message, emoji) => {
    const conv = internalSelectedRef.current;
    if (!conv || !message?.messageId) return;
    const current = internalMessagesRef.current.find((m) => m.messageId === message.messageId)?.reactions || [];
    const mine = current.find((r) => r.uid === uid && r.emoji === emoji);
    const optimistic = mine ? current.filter((r) => r !== mine) : [...current, { uid, emoji, at: new Date().toISOString() }];
    setInternalMessages((prev) => prev.map((m) => m.messageId === message.messageId ? { ...m, reactions: optimistic } : m));
    try {
      const data = await internalApi("/api/internal-chat/reactions", {
        method: "POST",
        body: JSON.stringify({ conversationId: conv.conversationId, messageId: message.messageId, emoji }),
      });
      setInternalMessages((prev) => prev.map((m) => m.messageId === message.messageId ? { ...m, reactions: data.reactions || [] } : m));
    } catch {
      setInternalMessages((prev) => prev.map((m) => m.messageId === message.messageId ? { ...m, reactions: current } : m));
    }
  }, [internalApi, uid]);

  const createGroup = useCallback(async ({ name, description, memberUids, photo }) => {
    const data = await internalApi("/api/internal-chat/groups", {
      method: "POST",
      body: JSON.stringify({ name, description, memberUids }),
    });
    let conversation = normalizeConv(data.conversation, uid);
    if (photo) {
      const form = new FormData();
      form.append("file", photo);
      const res = await authFetch(`/api/internal-chat/groups/${encodeURIComponent(conversation.conversationId)}/photo`, { method: "POST", body: form }, user);
      const photoData = await res.json().catch(() => ({}));
      if (res.ok && photoData.conversation) conversation = normalizeConv(photoData.conversation, uid);
      else if (!res.ok) throw new Error(photoData.message || "Could not upload group photo");
    }
    setInternalConversations((prev) => [conversation, ...prev.filter((c) => c.conversationId !== conversation.conversationId)]);
    internalOpenConversation(conversation);
    return conversation;
  }, [internalApi, uid, user, internalOpenConversation]);

  const addGroupMembers = useCallback(async (memberUids) => {
    const conv = internalSelectedRef.current;
    if (!conv?.isGroup) return;
    const data = await internalApi(`/api/internal-chat/groups/${encodeURIComponent(conv.conversationId)}/members`, {
      method: "POST",
      body: JSON.stringify({ uids: memberUids }),
    });
    const normalized = normalizeConv(data.conversation, uid);
    setInternalConversations((prev) => prev.map((c) => c.conversationId === normalized.conversationId ? normalized : c));
    setInternalSelected(normalized);
    internalSelectedRef.current = normalized;
  }, [internalApi, uid]);

  const groupAction = useCallback(async (action, payload) => {
    const conv = internalSelectedRef.current;
    if (!conv?.isGroup) return;
    const base = `/api/internal-chat/groups/${encodeURIComponent(conv.conversationId)}`;
    try {
      if (action === "add-members") { setGroupModal({ mode: "add" }); return; }
      if (action === "details") {
        await internalApi(base, { method: "PATCH", body: JSON.stringify(payload) });
      } else if (action === "photo") {
        const form = new FormData();
        form.append("file", payload);
        const res = await authFetch(`${base}/photo`, { method: "POST", body: form }, user);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.message || "Could not update group photo");
      } else if (action === "remove" || action === "role") {
        const url = action === "remove" ? `${base}/members?uid=${encodeURIComponent(payload)}` : `${base}/members`;
        const options = action === "remove"
          ? { method: "DELETE" }
          : { method: "PATCH", body: JSON.stringify(payload) };
        await internalApi(url, options);
      } else if (action === "leave" || action === "delete") {
        const confirmed = await Swal.fire({
          title: action === "delete" ? "Delete this group?" : "Leave this group?",
          text: action === "delete" ? "Messages and call history in this group will be removed. This cannot be undone." : "You will no longer receive messages from this group.",
          icon: "warning",
          showCancelButton: true,
          confirmButtonColor: "#dc2626",
          confirmButtonText: action === "delete" ? "Delete group" : "Leave group",
        });
        if (!confirmed.isConfirmed) return;
        await internalApi(action === "delete" ? base : `${base}/leave`, { method: action === "delete" ? "DELETE" : "POST" });
        setInternalConversations((prev) => prev.filter((c) => c.conversationId !== conv.conversationId));
        internalActiveIdRef.current = null;
        internalSelectedRef.current = null;
        setInternalSelected(null);
        setInternalMessages([]);
        return;
      }
      const fresh = await internalApi(`/api/internal-chat/conversations?limit=50`);
      const match = (fresh.items || []).find((c) => c.conversationId === conv.conversationId);
      if (match) {
        const normalized = normalizeConv(match, uid);
        setInternalConversations((prev) => prev.map((c) => c.conversationId === normalized.conversationId ? normalized : c));
        setInternalSelected(normalized);
        internalSelectedRef.current = normalized;
      }
    } catch (error) {
      Swal.fire({ toast: true, position: "top-end", icon: "error", title: error.message || "Could not update group", timer: 4000, showConfirmButton: false });
    }
  }, [internalApi, uid, user]);

  const notifyTyping = useCallback(async (typing) => {
    const conv = internalSelectedRef.current;
    if (!conv || conv.pending) return;
    try {
      await internalApi("/api/internal-chat/typing", {
        method: "POST",
        body: JSON.stringify({ conversationId: conv.conversationId, typing }),
      });
    } catch {
      // Typing is best-effort
    }
  }, [internalApi]);

  const internalStartCall = useCallback((callType) => {
    const conv = internalSelectedRef.current;
    if (!conv?.peer?.uid || conv.pending) return;
    call?.startCall({
      conversationId: conv.conversationId,
      targetUid: conv.peer.uid,
      targetName: conv.peer.displayName,
      targetAvatar: conv.peer.avatar,
      callType,
      system: "internal",
    });
  }, [call]);

  const internalOnlineStatus = useMemo(() => {
    const map = {};
    for (const conv of internalConversations) {
      const peerUid = conv.peer?.uid;
      if (peerUid) map[conv.conversationId] = internalOnlineMap[peerUid] ?? conv.peer?.online ?? false;
    }
    return map;
  }, [internalConversations, internalOnlineMap]);

  const internalPeerOnline = internalSelected?.peer ? (internalOnlineRef.current[internalSelected.peer.uid] ?? internalSelected.peer.online) : false;

  // ========================
  // RENDER
  // ========================
  return (
    <div className="admin-chat-layout">
      {/* Conversation list */}
      <div className={`admin-chat-side flex-col overflow-hidden border border-slate-200 bg-white shadow-sm ${listOpen ? "admin-chat-side--open flex" : ""}`}>
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-3 py-3 md:hidden">
          <h2 className="text-sm font-bold text-slate-900">Conversations</h2>
          <button type="button" onClick={() => setListOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Close conversation list"><X size={18} /></button>
        </div>

        {/* Search bar */}
        <div className="shrink-0 border-b border-slate-200 p-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={mode === "external" ? search : internalSearch}
              onChange={(e) => mode === "external" ? setSearch(e.target.value) : setInternalSearch(e.target.value)}
              placeholder={mode === "external" ? "Search conversations" : "Search conversations"}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:outline-none"
            />
          </div>

          {/* Mode tabs row - below search */}
          <div className="mt-3 flex gap-1 flex-wrap">
            {mode === "external" && (
              <>
                {["all", "unread", "open", "closed"].map((f) => (
                  <button key={f} onClick={() => setStatusFilter(f)} className={`rounded-full px-2 py-1 text-[11px] font-medium ${statusFilter === f ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-600"}`}>
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </>
            )}
          </div>

          {/* Internal Chat button row - separate row below tabs */}
          <div className="mt-2 flex gap-2 flex-wrap items-center">
            {mode === "external" && (
              <button
                type="button"
                onClick={() => setMode("internal")}
                className="flex items-center gap-1.5 rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-sm font-medium text-orange-700 transition hover:bg-orange-50"
                aria-label="Switch to internal staff chat"
              >
                <UsersRound size={14} /> Internal Chat
              </button>
            )}
            {mode === "internal" && (
              <button
                type="button"
                onClick={() => setMode("external")}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                aria-label="Switch to customer chat"
              >
                <MessageCircle size={14} /> Customer Chat
              </button>
            )}
          </div>

          {/* Action buttons */}
          {mode === "external" ? (
            <button
              type="button"
              onClick={() => setNewCustomerChatOpen(true)}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-3 py-2 text-sm font-semibold text-white transition hover:bg-orange-600"
            >
              <MessageCirclePlus size={16} /> New conversation
            </button>
          ) : (
            <>
              <button type="button" onClick={() => setDirectoryOpen(true)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 px-3 py-2 text-sm font-semibold text-white transition hover:bg-orange-600">
                <MessageCirclePlus size={16} /> New conversation
              </button>
              <button type="button" onClick={() => setGroupModal({ mode: "create" })} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-orange-300 px-3 py-2 text-sm font-semibold text-orange-700 transition hover:bg-orange-50">
                <UsersRound size={16} /> New group
              </button>
            </>
          )}
        </div>

        {/* Conversation list */}
        <div className="admin-chat-scroll min-h-0 flex-1 overflow-y-auto">
          {mode === "external" ? (
            <>
              {conversations.map((c) => (
                <button key={c.conversationId} onClick={() => { openConversation(c); setListOpen(false); }} className={`w-full text-left px-3 py-3 border-b border-slate-100 hover:bg-slate-50 ${selectedId === c.conversationId ? "bg-orange-50" : ""}`}>
                  <div className="flex items-center gap-2">
                    <ChatParticipantAvatar
                      person={{ displayName: c.customerName || c.customerEmail, avatar: c.customerAvatar }}
                      size="h-9 w-9"
                      online={onlineMap[c.customerId] ?? c.customerOnline}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <HighlightedName name={c.customerName || c.customerEmail || "Customer"} className="text-[13px] leading-5 max-w-[180px]" />
                        <span className="text-[10px] text-slate-400 shrink-0">{c.lastMessageAt ? new Date(c.lastMessageAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</span>
                      </div>
                      <p className="truncate text-xs text-slate-500">{c.lastMessage || "No messages"}</p>
                    </div>
                    {c.unreadForStaff > 0 && (
                      <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">{c.unreadForStaff}</span>
                    )}
                  </div>
                </button>
              ))}
              {conversations.length === 0 && <p className="p-4 text-center text-xs text-slate-400">No conversations</p>}
            </>
          ) : (
            <>
              {loadingList && (
                <div className="space-y-2 p-3">
                  {[0, 1, 2, 3].map((i) => <div key={i} className="animate-pulse rounded-xl bg-slate-100 p-3"><div className="h-4 w-2/3 rounded bg-slate-200" /></div>)}
                </div>
              )}
              {!loadingList && internalError && (
                <div className="p-4 text-center">
                  <p className="text-xs text-red-500">{internalError}</p>
                  <button onClick={loadInternalConversations} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary"><RefreshCw size={12} /> Retry</button>
                </div>
              )}
              {!loadingList && !internalError && internalConversations.length === 0 && (
                <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-slate-400">
                  <Users size={28} />
                  <p className="text-sm">No conversations yet</p>
                  <p className="text-xs">Start one with an admin or staff member.</p>
                </div>
              )}
              {!loadingList && internalConversations.map((conv) => (
                <InternalConversationItem
                  key={conv.conversationId}
                  conv={conv}
                  active={internalSelected?.conversationId === conv.conversationId}
                  online={internalOnlineStatus[conv.conversationId]}
                  onOpen={internalOpenConversation}
                />
              ))}
            </>
          )}
        </div>
      </div>

      {/* Main conversation area */}
      <div className="admin-chat-main flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {mode === "external" ? (
          // EXTERNAL CHAT VIEW
          selectedConv ? (
            <>
              <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-3 py-2 sm:px-4 sm:py-3">
                <button type="button" onClick={() => setListOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 md:hidden" aria-label="Back to conversations"><ArrowLeft size={18} /></button>
                <ChatParticipantAvatar
                  person={{ displayName: selectedConv.customerName || selectedConv.customerEmail, avatar: selectedConv.customerAvatar }}
                  size="h-9 w-9 shrink-0"
                  online={selectedCustomerOnline}
                />
                <div className="min-w-0 flex-1">
                  <HighlightedName name={selectedConv.customerName || selectedConv.customerEmail} className="text-sm leading-5 max-w-full" />
                  <p className="truncate text-xs text-slate-500">{selectedConv.status} · {selectedConv.assignedStaffName || "Unassigned"} · {selectedCustomerOnline ? "Online" : "Offline"}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                  <button type="button" onClick={() => startCall("voice")} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100" aria-label="Voice call"><Phone size={18} /></button>
                  <button type="button" onClick={() => startCall("video")} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100" aria-label="Video call"><Video size={18} /></button>
                  <button type="button" onClick={() => setInfoOpen((open) => !open)} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500" aria-label="Shared conversation information" aria-expanded={infoOpen}><Info size={18} /></button>
                  <button type="button" onClick={() => setDetailsOpen(true)} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 xl:hidden" aria-label="Customer information"><UserIcon size={18} /></button>
                </div>
              </div>
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <div ref={listRefCallback} onScroll={handleScroll} className="admin-chat-scroll h-full overflow-y-auto bg-slate-50 p-3">
                  {loading && <p className="text-center text-xs text-slate-400">Loading...</p>}
                  <ChatHistoryStatus loadingOlder={loadingOlder} showBeginning={!hasOlder && !loading && messages.length > 0} />
                  {messages.map((m, index) => {
                    const previous = messages[index - 1];
                    const changedDay = !previous || new Date(previous.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
                    return (
                      <React.Fragment key={m.clientId || m.messageId}>
                        {changedDay && <ChatDateSeparator value={m.createdAt} />}
                        <ChatMessageBubble
                          message={m}
                          isOwn={m.senderId === uid}
                          showSender={m.senderId !== uid}
                          senderOnline={Boolean(onlineMap[m.senderId] ?? (m.senderId === selectedConv.customerId && selectedCustomerOnline))}
                          onRetry={retryMessage}
                          onReply={setReplyTo}
                          onJumpToMessage={jumpToMessage}
                          highlighted={highlightedMessageId === m.messageId}
                          uid={uid}
                          onReact={reactToMessage}
                        />
                      </React.Fragment>
                    );
                  })}
                  <div ref={bottomRef} aria-hidden="true" />
                </div>
                <ScrollToLatestButton visible={showScrollToLatest} onClick={() => scrollToLatest()} />
                {infoOpen && <ChatInfoPanel
                  conversationKey={selectedId}
                  fetchPage={fetchSharedPage}
                  getAttachmentUrl={getAttachmentUrl}
                  onClose={() => setInfoOpen(false)}
                />}
              </div>
              <div className="min-w-0 shrink-0">
                <ChatComposer uid={uid} uploadUrl="/api/user/chat/attachments" onSend={handleSend} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} />
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center text-slate-400">
              <MessageCircle size={32} aria-hidden="true" />
              <p className="text-sm">Select a conversation to start chatting</p>
              <button type="button" onClick={() => setListOpen(true)} className="flex min-h-10 items-center gap-2 rounded-lg bg-orange-500 px-4 text-sm font-semibold text-white md:hidden">
                <Menu size={16} /> Open conversations
              </button>
            </div>
          )
        ) : (
          // INTERNAL CHAT VIEW
          internalSelected ? (
            <>
              <header className="flex items-center gap-2 border-b border-slate-200 px-3 py-3 sm:px-4">
                <button type="button" onClick={() => { setInternalSelected(null); internalSelectedRef.current = null; internalActiveIdRef.current = null; }} className="rounded-full p-2 text-slate-500 hover:bg-slate-100 md:hidden" aria-label="Back to conversations"><ArrowLeft size={18} /></button>
                {internalSelected.isGroup ? (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-100 text-orange-700"><UsersRound size={19} aria-hidden="true" /></span>
                ) : (
                  <ChatParticipantAvatar person={internalSelected.peer} size="h-10 w-10" online={internalPeerOnline} />
                )}
                <div className="min-w-0 flex-1">
                  <HighlightedName name={internalSelected.peer?.displayName || "Colleague"} className="text-sm leading-5 max-w-full" />
                  <p className="truncate text-xs text-slate-500">
                    {internalSelected.pending ? <span className="text-orange-600">Opening conversation...</span>
                      : internalSelected.isGroup ? `${(internalSelected.participants || []).length} members${typingPeer ? " · typing..." : ""}`
                      : typingPeer ? <span className="text-orange-600">typing...</span>
                      : `${designationOf(internalSelected.peer)}${internalPeerOnline ? " · Online" : " · Offline"}`}
                  </p>
                </div>
                <button type="button" onClick={() => internalStartCall("voice")} disabled={internalSelected.pending || internalSelected.isGroup} className="rounded-full p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-40" aria-label="Voice call"><Phone size={18} /></button>
                <button type="button" onClick={() => internalStartCall("video")} disabled={internalSelected.pending || internalSelected.isGroup} className="rounded-full p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-40" aria-label="Video call"><Video size={18} /></button>
                <button type="button" onClick={() => setInternalInfoOpen((open) => !open)} disabled={internalSelected.pending} className="rounded-full p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 disabled:opacity-40" aria-label="Shared conversation information" aria-expanded={internalInfoOpen}><Info size={18} /></button>
              </header>
              <div className="relative min-h-0 flex-1">
                <div ref={internalListRefCallback} onScroll={internalHandleScroll} className="h-full overflow-y-auto bg-slate-50 px-3 py-3 sm:px-4">
                  <ChatHistoryStatus loadingOlder={internalLoadingOlder} showBeginning={!internalHasOlder && !loadingThread && internalMessages.length > 0} />
                  {internalHasOlder && !loadingThread && !internalLoadingOlder && (
                    <div className="mb-3 flex justify-center">
                      <button
                        type="button"
                        onClick={internalHandleLoadOlder}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-500 shadow-sm hover:bg-slate-50"
                      >
                        Load earlier messages
                      </button>
                    </div>
                  )}
                  {loadingThread && (
                    <div className="space-y-3" aria-label="Loading messages">
                      {[0, 1, 2].map((i) => <div key={i} className={`h-12 w-2/3 animate-pulse rounded-2xl bg-slate-200 ${i % 2 ? "ml-auto" : ""}`} />)}
                    </div>
                  )}
                  {!loadingThread && internalMessages.length === 0 && (
                    <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
                      <Users size={28} />
                      <p className="mt-2 text-sm">No messages yet</p>
                      <p className="text-xs">Say hello to {internalSelected.peer?.displayName || "your colleague"}.</p>
                    </div>
                  )}
                  {!loadingThread && internalMessages.map((m, index) => {
                    const previous = internalMessages[index - 1];
                    const changedDay = !previous || new Date(previous.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
                    return (
                      <React.Fragment key={m.clientId || m.messageId}>
                        {changedDay && <ChatDateSeparator value={m.createdAt} />}
                        <InternalMessageBubble
                          message={m}
                          isOwn={m.senderId === uid}
                          showSender={m.senderId !== uid}
                          senderOnline={m.senderId !== uid && internalPeerOnline}
                          conversationId={internalSelected.conversationId}
                          uid={uid}
                          onRetry={internalRetryMessage}
                          onReply={setInternalReplyTo}
                          onJumpToMessage={internalJumpToMessage}
                          highlighted={internalHighlightedMessageId === m.messageId}
                          onReact={internalReactToMessage}
                          showSenderName={Boolean(internalSelected.isGroup)}
                        />
                      </React.Fragment>
                    );
                  })}
                  <div ref={internalBottomRef} aria-hidden="true" />
                </div>
                <ScrollToLatestButton visible={internalShowScrollToLatest} onClick={() => internalScrollToLatest()} />
                {internalInfoOpen && <ChatInfoPanel
                  conversationKey={internalSelected.conversationId}
                  fetchPage={internalFetchSharedPage}
                  getAttachmentUrl={internalGetAttachmentUrl}
                  onClose={() => setInternalInfoOpen(false)}
                  group={internalSelected.isGroup ? internalSelected : null}
                  uid={uid}
                  onlineMap={internalOnlineMap}
                  canManage={Boolean(internalSelected.isGroup && (internalSelected.admins || []).includes(uid))}
                  onGroupAction={groupAction}
                />}
              </div>
              <InternalComposer onSend={internalSendMessage} onTyping={notifyTyping} disabled={internalSelected.pending} replyTo={internalReplyTo} onCancelReply={() => setInternalReplyTo(null)} />
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-400">
              <Users size={36} />
              <p className="text-sm">Select a conversation to start chatting</p>
              <button type="button" onClick={() => setDirectoryOpen(true)} className="mt-2 rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-600">Start a new conversation</button>
            </div>
          )
        )}
      </div>

      {/* Right info panel - external chat */}
      {mode === "external" && (
        <div className="admin-chat-info admin-chat-scroll space-y-4 overflow-y-auto">
          <CustomerInfoPanel selectedConv={selectedConv} staffList={staffList} assignTo={assignTo} setStatus={setStatus} />
        </div>
      )}

      {/* Right info panel - internal chat */}
      {mode === "internal" && internalSelected && (
        <aside className="hidden w-64 shrink-0 space-y-3 overflow-y-auto xl:block">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900">About</h3>
            <div className="mt-3 flex flex-col items-center text-center">
              <ChatParticipantAvatar person={internalSelected.peer} size="h-14 w-14" online={internalPeerOnline} />
              <div className="mt-2"><HighlightedName name={internalSelected.peer?.displayName} className="text-sm leading-5" /></div>
              <p className="text-xs text-slate-500">{designationOf(internalSelected.peer)}</p>
              <p className="mt-1 text-[11px] text-slate-400">{internalSelected.peer?.email}</p>
            </div>
          </div>
          <CallHistoryPanel calls={internalCalls} loading={loadingCalls} />
        </aside>
      )}

      {/* Mobile customer info drawer */}
      {detailsOpen && (
        <div
          className="fixed inset-0 z-[100] flex justify-end bg-slate-950/50 xl:hidden"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsOpen(false); }}
        >
          <aside role="dialog" aria-modal="true" aria-label="Customer information" className="flex h-full w-[min(22rem,88vw)] flex-col bg-[#F8F5F1] shadow-2xl">
            <header className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
              <h2 className="text-sm font-bold text-slate-900">Chat information</h2>
              <button type="button" onClick={() => setDetailsOpen(false)} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Close customer information"><X size={18} /></button>
            </header>
            <div className="admin-chat-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              <CustomerInfoPanel selectedConv={selectedConv} staffList={staffList} assignTo={assignTo} setStatus={setStatus} />
            </div>
          </aside>
        </div>
      )}

      {/* Modals */}
      <NewCustomerChatModal
        open={newCustomerChatOpen}
        onClose={() => setNewCustomerChatOpen(false)}
        onSelect={startCustomerConversation}
      />

      <NewChatModal
        key={directoryOpen ? "directory-open" : "directory-closed"}
        open={directoryOpen}
        onClose={() => setDirectoryOpen(false)}
        onSelect={startInternalConversation}
      />

      <GroupMembersModal
        key={groupModal ? `${groupModal.mode}-open` : "group-closed"}
        open={Boolean(groupModal)}
        mode={groupModal?.mode || "create"}
        group={internalSelected}
        api={internalApi}
        onClose={() => setGroupModal(null)}
        onSubmit={async ({ name, description, memberUids, photo }) => {
          if (groupModal?.mode === "create") return createGroup({ name, description, memberUids, photo });
          return addGroupMembers(memberUids);
        }}
      />
    </div>
  );
}