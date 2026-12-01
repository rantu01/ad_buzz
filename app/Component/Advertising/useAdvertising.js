"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/app/Component/Auth/AuthProvider";
import { authFetch } from "@/lib/authFetch";

/** Authenticated GET for advertising APIs. Never renders fake/placeholder data. */
export function useAdvertisingData(url, { enabled = true } = {}) {
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [revision, setRevision] = useState(0);
  const seq = useRef(0);

  const reload = useCallback(() => setRevision((v) => v + 1), []);
  const active = Boolean(enabled && url && user?.uid && !authLoading);

  useEffect(() => {
    if (!active) return;
    const current = ++seq.current;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setLoading(true);
      setError(null);
      authFetch(url, {}, user)
        .then(async (res) => {
          const json = await res.json().catch(() => ({}));
          if (!res.ok || json.success === false) throw new Error(json.message || `Request failed (${res.status})`);
          return json;
        })
        .then((json) => { if (!cancelled && current === seq.current) setData(json); })
        .catch((err) => { if (!cancelled && current === seq.current) setError(err.message || "Unable to load data."); })
        .finally(() => { if (!cancelled && current === seq.current) setLoading(false); });
    });
    return () => { cancelled = true; };
    // `user` is the Firebase identity object from the stable AuthProvider; it
    // does not change identity on unrelated re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, enabled, active, authLoading, revision, user?.uid]);

  return { data, loading: loading && active, error, reload, user };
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
