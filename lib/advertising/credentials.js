// Meta credential resolution for the Advertising Management System.
//
// SINGLE SOURCE OF TRUTH: the `metaSettings` document written by the existing
// /admin/meta-api settings page. This module is a READ-ONLY adapter over that
// existing configuration mechanism. It never stores, duplicates or accepts a
// second access token, and it never returns the token to a caller.

import crypto from "crypto";
import { getMetaSettings } from "@/lib/metaSettingsModel";
import { getAccessToken } from "@/lib/metaApiService";

export function fingerprint(value) {
  if (!value) return null;
  return crypto.createHash("sha256").update(String(value)).digest("hex").slice(0, 12);
}

/**
 * Returns credentials usable by the server-side Meta client.
 * The returned object MUST NEVER be serialized into an API response.
 */
export async function getMetaCredentials() {
  // Same document, same accessor used by lib/metaApiService.getAccessToken().
  const settings = await getMetaSettings().catch(() => null);
  if (!settings?.accessToken) {
    return {
      accessToken: null,
      appId: settings?.appId || null,
      appSecret: settings?.appSecret || null,
      businessManagerId: settings?.businessManagerId || null,
      source: "none",
      hasToken: false,
      tokenFingerprint: null,
    };
  }

  // Delegate the actual token read to the existing Meta service so both
  // systems share one configuration and one error behaviour.
  let token;
  try {
    token = await getAccessToken();
  } catch {
    return {
      accessToken: null,
      appId: settings.appId || null,
      appSecret: settings.appSecret || null,
      businessManagerId: settings.businessManagerId || null,
      source: "none",
      hasToken: false,
      tokenFingerprint: null,
    };
  }

  return {
    accessToken: token,
    appId: settings.appId || null,
    appSecret: settings.appSecret || null,
    businessManagerId: settings.businessManagerId || null,
    source: "meta-api-settings",
    hasToken: true,
    tokenFingerprint: fingerprint(token),
    expiresAt: settings.tokenExpiresAt || settings.expiresAt || null,
    configuredAt: settings.updatedAt || null,
  };
}

/** Safe status payload — guaranteed to contain no secret material. */
export async function getCredentialStatus() {
  const creds = await getMetaCredentials();
  return {
    configured: Boolean(creds.hasToken),
    source: creds.source,
    appId: creds.appId || null,
    businessManagerId: creds.businessManagerId || null,
    tokenFingerprint: creds.tokenFingerprint,
    expiresAt: creds.expiresAt || null,
    configuredAt: creds.configuredAt || null,
    hasAppSecret: Boolean(creds.appSecret),
    // Where an administrator changes this configuration. There is no second
    // credential form in the Advertising module.
    configPage: "/admin/meta-api",
  };
}
