import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { getWhatsAppSettings, updateWhatsAppSettings, getNotificationLogs } from "@/lib/whatsappSettingsModel";
import { testWhatsAppConnection } from "@/lib/whatsappService";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "whatsapp", "read", "view WhatsApp settings");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const settings = await getWhatsAppSettings();
    const safe = settings
      ? {
          enabled: settings.enabled || false,
          phoneNumberId: settings.phoneNumberId || "",
          businessAccountId: settings.businessAccountId || "",
          notifyOnDeposit: settings.notifyOnDeposit ?? true,
          notifyOnBalanceFreeze: settings.notifyOnBalanceFreeze ?? true,
          updatedAt: settings.updatedAt || null,
          hasAccessToken: Boolean(settings.accessToken),
        }
      : null;

    return NextResponse.json({ success: true, settings: safe });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const auth = await requireAdminSection(request, "whatsapp", "update", "update WhatsApp settings");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const body = await request.json();
    const { enabled, phoneNumberId, businessAccountId, accessToken, notifyOnDeposit, notifyOnBalanceFreeze } = body;

    const updates = {};
    if (enabled !== undefined) updates.enabled = Boolean(enabled);
    if (phoneNumberId !== undefined) updates.phoneNumberId = phoneNumberId;
    if (businessAccountId !== undefined) updates.businessAccountId = businessAccountId;
    if (accessToken !== undefined) updates.accessToken = accessToken;
    if (notifyOnDeposit !== undefined) updates.notifyOnDeposit = Boolean(notifyOnDeposit);
    if (notifyOnBalanceFreeze !== undefined) updates.notifyOnBalanceFreeze = Boolean(notifyOnBalanceFreeze);

    const result = await updateWhatsAppSettings(updates);

    // Test connection if credentials were provided (similar to Meta API)
    let connectionTest = null;
    if ((accessToken || phoneNumberId) && result?.phoneNumberId && result?.accessToken) {
      connectionTest = await testWhatsAppConnection();
    }

    const safe = result
      ? {
          enabled: result.enabled || false,
          phoneNumberId: result.phoneNumberId || "",
          businessAccountId: result.businessAccountId || "",
          notifyOnDeposit: result.notifyOnDeposit ?? true,
          notifyOnBalanceFreeze: result.notifyOnBalanceFreeze ?? true,
          hasAccessToken: Boolean(result.accessToken),
          updatedAt: result.updatedAt,
        }
      : null;

    return NextResponse.json({ success: true, settings: safe, connectionTest });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
