import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { getBalanceLogs } from "@/lib/balanceLog";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "balance_logs", "read", "view portal activity logs");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const { searchParams } = new URL(request.url);
    const uid = searchParams.get("uid") || "all";
    const type = searchParams.get("type") || "all";
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "50");
    const search = searchParams.get("search") || "";

    const result = await getBalanceLogs({ uid, type, startDate, endDate, page, limit, search });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to fetch balance logs" }, { status: 500 });
  }
}
