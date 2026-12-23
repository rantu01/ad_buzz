import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { getNotificationLogs } from "@/lib/whatsappSettingsModel";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "whatsapp", "read", "view WhatsApp logs");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const logs = await getNotificationLogs();
    return NextResponse.json({ success: true, logs });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
