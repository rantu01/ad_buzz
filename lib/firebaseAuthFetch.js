export async function fetchWithFirebaseAuth(url, options = {}, user = null, legacyUid = "") {
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body && typeof options.body === "string") {
    headers.set("Content-Type", "application/json");
  }

  let token = "";
  if (user && typeof user.getIdToken === "function") {
    try {
      token = await user.getIdToken();
    } catch {
      // Preserve the request's existing unauthenticated/legacy behavior.
    }
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  } else if (!headers.has("Authorization") && legacyUid) {
    headers.set("x-user-id", String(legacyUid));
  }

  const fetchOptions = {
    ...options,
    headers,
    cache: options.cache || "no-store",
  };
  const response = await fetch(url, fetchOptions);
  const reusableBody =
    !options.body ||
    (typeof options.body.getReader !== "function" &&
      typeof options.body.pipe !== "function");

  if (response.status !== 401 || !token || !reusableBody) return response;

  let refreshedToken;
  try {
    refreshedToken = await user.getIdToken(true);
  } catch {
    return response;
  }
  if (!refreshedToken) return response;

  headers.set("Authorization", `Bearer ${refreshedToken}`);
  return fetch(url, fetchOptions);
}
