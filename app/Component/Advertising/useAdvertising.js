"use client";

import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { authFetch } from "@/lib/authFetch";

/** Authenticated GET for advertising APIs. Never renders fake/placeholder data. */
export function useAdvertisingData(url, { enabled = true } = {}) {
  const { user, loading: authLoading } = useAuth();
  const active = Boolean(enabled && url && user?.uid && !authLoading);
  const query = useQuery({
    queryKey: ["advertising", user?.uid || "", url || ""],
    enabled: active,
    queryFn: async ({ signal }) => {
      const res = await authFetch(url, { signal }, user);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) throw new Error(json.message || `Request failed (${res.status})`);
      return json;
    },
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const refetch = query.refetch;
  const reload = useCallback(() => refetch(), [refetch]);

  return {
    data: query.data ?? null,
    loading: active && query.isFetching,
    error: query.error?.message || null,
    reload,
    user,
  };
}

/**
 * Warm the shared React Query cache on nav hover. Uses exactly the same
 * query key and fetcher as useAdvertisingData, so the subsequent page mount
 * reuses the in-flight/cached response instead of starting a new waterfall.
 */
export function useAdvertisingPrefetch() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  return useCallback((url) => {
    if (!url || authLoading || !user?.uid) return;
    queryClient.prefetchQuery({
      queryKey: ["advertising", user.uid, url],
      queryFn: async ({ signal }) => {
        const res = await authFetch(url, { signal }, user);
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false) throw new Error(json.message || `Request failed (${res.status})`);
        return json;
      },
      staleTime: 30_000,
    }).catch(() => {});
  }, [queryClient, user, authLoading]);
}

export function useDebouncedValue(value, delay = 250) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timeout);
  }, [value, delay]);

  return debouncedValue;
}

/** Authenticated mutating request with a consistent {ok,status,data} result. */
export function useAdvertisingAction() {
  const { user } = useAuth();
  return useCallback(async (url, options = {}) => {
    try {
      const res = await authFetch(url, { ...options, method: options.method || "POST" }, user);
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok && json.success !== false, status: res.status, data: json };
    } catch (err) {
      return { ok: false, status: 0, data: { message: err.message || "Network error" } };
    }
  }, [user]);
}
