import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS } from "@/lib/permissions";
import {
  approveRefundClaim,
  deleteRefundProof,
  findAdminRefundClaim,
  saveRefundProof,
} from "@/lib/refundModel";
import {
  MAX_ADMIN_NOTE_LENGTH,
  isPendingRefundStatus,
  sanitizeMultilineText,
} from "@/lib/refundConstants";
import { notifyRefundDecision } from "@/lib/refundNotifications";

export const runtime = "nodejs";

function errorResponse(error, fallbackMessage) {
  const status = Number.isInteger(error?.status) ? error.status : 500;
  if (status >= 500) {
    console.error("[admin/refunds/approve] failed:", error?.message || error);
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
  let savedProof = null;
  let approvalCommitted = false;
  try {
    const auth = await requireAdmin(
      request,
      PERMISSIONS.APPROVE_DEPOSITS,
      "approve refund requests"
    );
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message, code: auth.code },
        { status: auth.status }
      );
    }

    const { id } = await params;
    const claim = await findAdminRefundClaim(id);
    if (!claim) {
      return NextResponse.json(
        { success: false, message: "Refund request not found." },
        { status: 404 }
      );
    }
    if (!isPendingRefundStatus(claim.status)) {
      return NextResponse.json(
        {
          success: false,
          message: `This refund request has already been ${claim.status === "approved" ? "approved" : "rejected"}.`,
          code: "REFUND_ALREADY_PROCESSED",
        },
        { status: 409 }
      );
    }

    let formData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid upload. Please attach the payment proof image as multipart form data.",
          code: "REFUND_PROOF_REQUIRED",
        },
        { status: 400 }
      );
    }

    const proofEntry =
      formData.get("proof") ??
      formData.get("paymentProof") ??
      formData.get("file") ??
      formData.get("screenshot");
    if (!proofEntry || typeof proofEntry === "string" || typeof proofEntry.arrayBuffer !== "function") {
      return NextResponse.json(
        {
          success: false,
          message: "Payment proof image is required before approving a refund.",
          code: "REFUND_PROOF_REQUIRED",
        },
        { status: 400 }
      );
    }

    const rawNote = formData.get("adminNote") ?? formData.get("note") ?? "";
    const adminNote = sanitizeMultilineText(typeof rawNote === "string" ? rawNote : "", MAX_ADMIN_NOTE_LENGTH + 1);
    if (adminNote.length > MAX_ADMIN_NOTE_LENGTH) {
      return NextResponse.json(
        {
          success: false,
          message: `Admin note must be ${MAX_ADMIN_NOTE_LENGTH} characters or fewer.`,
          code: "REFUND_NOTE_TOO_LONG",
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await proofEntry.arrayBuffer());
    const approver = {
      uid: auth.uid,
      name: auth.user.displayName || auth.user.email || "Admin",
      email: auth.user.email || "",
      role: auth.role,
    };

    savedProof = await saveRefundProof({
      refundId: String(claim._id),
      uid: String(claim.uid),
      file: {
        name: proofEntry.name,
        type: proofEntry.type,
        buffer,
      },
      uploadedBy: approver,
    });

    const result = await approveRefundClaim(id, {
      approver,
      adminNote,
      proof: savedProof,
    });
    approvalCommitted = true;

    await notifyRefundDecision({
      refund: result.refund,
      status: "approved",
      note: adminNote,
      actor: approver,
    });

    return NextResponse.json({
      success: true,
      refund: result.refund,
      walletBalanceBefore: result.walletBalanceBefore,
      walletBalanceAfter: result.walletBalanceAfter,
      message: "Refund request approved and wallet balance deducted.",
    });
  } catch (error) {
    if (savedProof?.id && !approvalCommitted) {
      await deleteRefundProof(savedProof.id).catch(() => {});
    }
    return errorResponse(error, "Failed to approve refund request");
  }
}
