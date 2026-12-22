import { NextResponse } from "next/server";
import { requireCustomer } from "@/lib/apiAuth";
import { getUserRefundById } from "@/lib/refundModel";

export async function GET(request, { params }) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message, code: auth.code },
        { status: auth.status }
      );
    }

    const { id } = await params;
    const refund = await getUserRefundById(auth.uid, id, { user: auth.user });
    if (!refund) {
      return NextResponse.json(
        { success: false, message: "Refund request not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true, refund });
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    if (status >= 500) {
      console.error("[user/refunds/[id]] failed:", error?.message || error);
    }
    return NextResponse.json(
      { success: false, message: error?.message || "Failed to fetch refund request" },
      { status }
    );
  }
}
