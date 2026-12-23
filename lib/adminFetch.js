// Client-side fetch wrapper for admin APIs. Attaches the current Firebase ID
// token (when available) so server routes can authorize via verified identity.
// Falls back to the legacy x-user-id header only if the caller explicitly
// passes a uid via options.legacyUid.
import { auth } from "@/lib/firebaseClient";
import { fetchWithFirebaseAuth } from "@/lib/firebaseAuthFetch";

export async function adminFetch(url, options = {}, user = null) {
  if (!user) {
    await auth.authStateReady();
    user = auth.currentUser;
  }

  const { legacyUid, ...fetchOptions } = options;
  return fetchWithFirebaseAuth(url, fetchOptions, user, legacyUid);
}

export async function adminJson(url, options = {}, user = null) {
  const res = await adminFetch(url, options, user);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data, res };
}

export default adminFetch;
