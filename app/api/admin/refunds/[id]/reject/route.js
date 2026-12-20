import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { rejectRefundClaim } from "@/lib/refundModel";
import { notifyRefundDecision } from "@/lib/refundNotifications";

function errorResponse(error, fallbackMessage) {
  const status = Number.isInteger(error?.status) ? error.status : 500;
  if (status >= 500) {
    console.error("[admin/refunds/reject] failed:", error?.message || error);
  }
  return NextResponse.json(
    {
      success: false,
      message: error?.message || fallbackMessage,
      ...(error?.code ? { code: error.code } : {}),
    },
    { status }
  );
}

export async function POST(request, { params }) {
  try {
    const auth = await requireAdmin(
      request,
      PERMISSIONS.REJECT_DEPOSITS,
      "reject refund requests"
    );
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message, code: auth.code },
        { status: auth.status }
      );
    }

    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, message: "Invalid rejection payload." },
        { status: 400 }
      );
    }

    const approver = {
      uid: auth.uid,
      name: auth.user.displayName || auth.user.email || "Admin",
      email: auth.user.email || "",
      role: auth.role,
    };
    const rejectionReason =
      typeof body.rejectionReason === "string" ? body.rejectionReason : body.reason;
    const adminNote = typeof body.adminNote === "string" ? body.adminNote : "";

    const result = await rejectRefundClaim(id, {
      approver,
      rejectionReason,
      adminNote,
    });

    await notifyRefundDecision({
      refund: result.refund,
      status: "rejected",
      reason: result.refund.rejectionReason || "",
      actor: approver,
    });

    return NextResponse.json({
      success: true,
      refund: result.refund,
      message: "Refund request rejected.",
    });
  } catch (error) {
    return errorResponse(error, "Failed to reject refund request");
  }
}
