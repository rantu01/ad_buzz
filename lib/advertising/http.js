// Shared HTTP helpers for the Advertising API routes.
// Identity is ALWAYS derived from the verified Firebase token; client
// supplied uids/roles are never trusted.

import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getAuthenticatedUser, requireAdmin } from "@/lib/apiAuth";
import { toPublicError } from "./errors";

export function ok(payload, extra = {}) {
  return NextResponse.json({ success: true, ...payload, ...extra });
}

/**
 * Cacheable response for READ-ONLY customer advertising data. The payload is
 * already authorization-scoped by requireCustomer, so `private` + Vary makes
 * a shared proxy unable to reuse it. A matching If-None-Match yields 304 with
 * no body, saving bandwidth without changing the JSON shape for normal calls.
 */
export function okCached(payload, request) {
  const body = JSON.stringify({ success: true, ...payload });
  const etag = `"${createHash("sha256").update(body).digest("base64").slice(0, 32)}"`;
  const headers = {
    "Cache-Control": "private, max-age=0, must-revalidate",
    ETag: etag,
    Vary: "Authorization",
  };
  const clientEtags = String(request?.headers?.get?.("if-none-match") || "")
    .split(",").map((value) => value.trim());
  if (clientEtags.includes(etag) || clientEtags.includes("*")) {
    return new NextResponse(null, { status: 304, headers });
  }
  return new NextResponse(body, {
    status: 200,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

export function fail(message, status = 400, extra = {}) {
  return NextResponse.json({ success: false, message: String(message || "Request failed"), ...extra }, { status });
}

/** Customer-only gate for all /api/advertising/* endpoints. */
export async function requireCustomer(request) {
  const auth = await getAuthenticatedUser(request);
  if (!auth.ok) return auth;
  const role = String(auth.role || "customer");
  // Advertising customer pages are strictly for customers. Staff members use
  // the separate, permission-gated /api/admin/advertising/* endpoints.
  if (role !== "customer") return { ok: false, status: 403, message: "Customer access required." };
  return auth;
}

/** Staff gate. Admin/director bypass via the existing requireAdmin logic. */
export async function requireStaff(request, permission) {
  return requireAdmin(request, permission);
}

export function authFailure(auth) {
  return fail(auth.message || "Unauthorized", auth.status || 401);
}

export function handleError(error) {
  const status = Number(error?.status) || (error?.type === "rate_limit" ? 429 : 500);
  const info = toPublicError(error);
  return fail(info.message, status, { errorType: info.type, errorCode: info.code });
}

export function readParams(request) {
  const { searchParams } = new URL(request.url);
  return {
    accountId: searchParams.get("accountId") || "",
    range: searchParams.get("range") || searchParams.get("dateRange") || "last_30d",
    from: searchParams.get("from") || "",
    to: searchParams.get("to") || "",
    refresh: ["1", "true", "yes"].includes(String(searchParams.get("refresh") || "").toLowerCase()),
    type: searchParams.get("type") || "campaigns",
    status: searchParams.get("status") || "all",
    search: searchParams.get("search") || "",
    metric: searchParams.get("metric") || "spend",
    groupBy: searchParams.get("groupBy") || "daily",
    breakdown: searchParams.get("breakdown") !== "0",
    q: searchParams.get("q") || "",
    page: Number(searchParams.get("page") || 1),
    limit: Number(searchParams.get("limit") || 20),
    after: searchParams.get("after") || "",
    section: searchParams.get("section") || "",
  };
}

export function dateInput(params) {
  return { range: params.range, from: params.from, to: params.to, refresh: params.refresh };
}
