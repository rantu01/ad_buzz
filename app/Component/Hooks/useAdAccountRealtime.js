"use client";

import { useState } from "react";
import useSSE from "./useSSE";
import { applyAdAccountRealtimeEvent } from "@/lib/adAccountRealtimePatch";

// Applies granular ad_account.* SSE events directly into a React Query list
// cache (row-level update — no full list refetch, pagination/search/filter
// state preserved). Falls back to invalidate only on generic legacy events.
export default function useAdAccountRealtime({ uid, queryClient, queryKey, channels = [] }) {
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState("");

  useSSE({
    uid,
    channels,
    onEvent: (type, data) => {
      if (type === "meta-status") {
        setSyncing(data?.state === "syncing");
        setSyncError(data?.state === "error" ? data?.lastError || "Meta synchronization failed" : "");
      }
      if (!queryClient || !queryKey) return;

      if (type === "ad_account.updated" || type === "ad_account.created" || type === "ad_account.deleted") {
        queryClient.setQueryData(queryKey, (old) => applyAdAccountRealtimeEvent(old, type, data));
        return;
      }

      if (type === "sync" || type === "meta" || type === "ad-account" || type === "message") {
        // Generic/legacy events: only refetch when the payload is not one of
        // the granular events handled above (prevents full refetch storms).
        if (data?.event && String(data.event).startsWith("ad_account.")) return;
        queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  return { syncing, syncError };
}
