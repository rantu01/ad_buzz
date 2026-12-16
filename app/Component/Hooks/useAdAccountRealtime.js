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
        const state = data?.state;
        setSyncing(state === "syncing");
        setSyncError(state === "error" ? data?.lastError || "Meta synchronization failed" : "");
        // A full reconcile refreshes lastSyncedAt for every account, but only
        // changed rows emit ad_account.updated. Refetch once the run completes
        // so the table and its "Last Sync"/"Sync Info" values reflect reality.
        if (state === "synced" && queryClient && queryKey) {
          queryClient.invalidateQueries({ queryKey });
        }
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
