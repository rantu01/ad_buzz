import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { testWhatsAppConnection } from "@/lib/whatsappService";

export async function POST(request) {
  try {
    const auth = await requireAdminSection(request, "whatsapp", "update", "test WhatsApp connection");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const result = await testWhatsAppConnection();
    if (result.success) {
      return NextResponse.json({ success: true, message: result.message, data: result.data });
    }
    return NextResponse.json({ success: false, message: result.message }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
