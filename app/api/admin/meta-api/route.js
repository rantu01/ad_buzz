import { NextResponse } from "next/server";
import { getMetaSettings, updateMetaSettings } from "@/lib/metaSettingsModel";
import { testConnection } from "@/lib/metaApiService";
import { requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS } from "@/lib/permissions";

function authFailureResponse(auth) {
  return NextResponse.json(
    { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
    { status: auth.status || 401 }
  );
}

export async function GET(request) {
  try {
    const auth = await requireAdmin(
      request,
      [PERMISSIONS.VIEW_META_API, PERMISSIONS.MANAGE_META_API],
      "view Meta API settings"
    );
    if (!auth.ok) return authFailureResponse(auth);

    const settings = await getMetaSettings();
    const safe = settings ? {
      businessManagerId: settings.businessManagerId || "",
      appId: settings.appId || "",
      autoSyncEnabled: settings.autoSyncEnabled || false,
      updatedAt: settings.updatedAt || null,
      hasAccessToken: Boolean(settings.accessToken),
      hasAppSecret: Boolean(settings.appSecret),
    } : null;
    return NextResponse.json({ success: true, settings: safe });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const auth = await requireAdmin(request, PERMISSIONS.MANAGE_META_API, "update Meta API settings");
    if (!auth.ok) return authFailureResponse(auth);

    const body = await request.json();
    const { businessManagerId, appId, accessToken, autoSyncEnabled, appSecret } = body;

    const updates = {};
    if (businessManagerId !== undefined) updates.businessManagerId = businessManagerId;
    if (appId !== undefined) updates.appId = appId;
    if (accessToken !== undefined && accessToken !== "") updates.accessToken = accessToken;
    if (appSecret !== undefined && appSecret !== "") updates.appSecret = appSecret;
    if (autoSyncEnabled !== undefined) updates.autoSyncEnabled = Boolean(autoSyncEnabled);

    const result = await updateMetaSettings(updates);

    if (accessToken || businessManagerId) {
      const test = await testConnection();
      return NextResponse.json({ success: true, settings: result, connectionTest: test });
    }

    return NextResponse.json({ success: true, settings: result });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
