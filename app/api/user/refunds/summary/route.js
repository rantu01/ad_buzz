import { NextResponse } from "next/server";
import { requireCustomer } from "@/lib/apiAuth";
import { getUserRefundSummary } from "@/lib/refundModel";

export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message, code: auth.code },
        { status: auth.status }
      );
    }

    const summary = await getUserRefundSummary(auth.uid, { user: auth.user });
    return NextResponse.json({ success: true, ...summary });
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    if (status >= 500) {
      console.error("[user/refunds/summary] failed:", error?.message || error);
    }
    return NextResponse.json(
      { success: false, message: error?.message || "Failed to fetch refund summary" },
      { status }
    );
  }
}
