// Client-side fetch wrapper for the Ad Account Request APIs. Attaches the
// current Firebase ID token so the server can derive identity from the
// verified token instead of trusting a client-supplied uid or role.
import { auth } from "@/lib/firebaseClient";
import { fetchWithFirebaseAuth } from "@/lib/firebaseAuthFetch";

export async function authFetch(url, options = {}, user = null) {
  if (!user) {
    await auth.authStateReady();
    user = auth.currentUser;
  }
  return fetchWithFirebaseAuth(url, options, user);
}

export async function authJson(url, options = {}, user = null) {
  const res = await authFetch(url, options, user);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}
