import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { getAdminRefundClaims, getAdminRefundStats } from "@/lib/refundModel";

export async function GET(request) {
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

    const { searchParams } = new URL(request.url);
    const [result, stats] = await Promise.all([
      getAdminRefundClaims({
        status: searchParams.get("status"),
        type: searchParams.get("type"),
        search: searchParams.get("search"),
        dateFrom: searchParams.get("dateFrom"),
        dateTo: searchParams.get("dateTo"),
        page: searchParams.get("page"),
        limit: searchParams.get("limit"),
        sort: searchParams.get("sort"),
      }),
      getAdminRefundStats(),
    ]);

    return NextResponse.json({ success: true, ...result, stats });
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    if (status >= 500) {
      console.error("[admin/refunds] list failed:", error?.message || error);
    }
    return NextResponse.json(
      { success: false, message: error?.message || "Failed to load refund requests" },
      { status }
    );
  }
}
