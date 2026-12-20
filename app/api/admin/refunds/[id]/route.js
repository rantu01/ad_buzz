import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { getAdminRefundDetail } from "@/lib/refundModel";

export async function GET(request, { params }) {
  try {
    const auth = await requireAdmin(
      request,
      [PERMISSIONS.VIEW_DEPOSITS, PERMISSIONS.APPROVE_DEPOSITS],
      "view refund verifications"
    );
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message, code: auth.code },
        { status: auth.status }
      );
    }

    const { id } = await params;
    const detail = await getAdminRefundDetail(id);
    if (!detail) {
      return NextResponse.json(
        { success: false, message: "Refund request not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, ...detail });
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    if (status >= 500) {
      console.error("[admin/refunds/[id]] failed:", error?.message || error);
    }
    return NextResponse.json(
      { success: false, message: error?.message || "Failed to load refund request" },
      { status }
    );
  }
}
