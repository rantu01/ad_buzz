import { NextResponse } from "next/server";
import { testWhatsAppConnection } from "@/lib/whatsappService";

export async function POST() {
  try {
    const result = await testWhatsAppConnection();
    if (result.success) {
      return NextResponse.json({ success: true, message: result.message, data: result.data });
    }
    return NextResponse.json({ success: false, message: result.message }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
