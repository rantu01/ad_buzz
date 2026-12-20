import { NextResponse } from "next/server";
import { requireCustomer } from "@/lib/apiAuth";
import {
  buildProofResponseHeaders,
  findUserRefundClaim,
  getRefundProofDocument,
  readRefundProofBuffer,
} from "@/lib/refundModel";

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
    // Ownership check: the claim is looked up with the verified uid.
    const claim = await findUserRefundClaim(auth.uid, id);
    if (!claim || !claim.proof?.id) {
      return NextResponse.json(
        { success: false, message: "Payment proof not found." },
        { status: 404 }
      );
    }

    const proofDoc = await getRefundProofDocument(claim.proof.id, {
      refundId: String(claim._id),
      uid: auth.uid,
    });
    if (!proofDoc) {
      return NextResponse.json(
        { success: false, message: "Payment proof not found." },
        { status: 404 }
      );
    }

    const buffer = readRefundProofBuffer(proofDoc);
    const { searchParams } = new URL(request.url);
    const download = searchParams.get("download") === "1" || searchParams.get("download") === "true";
    const headers = buildProofResponseHeaders(proofDoc, { download });
    headers["Content-Length"] = String(buffer.length);

    return new Response(buffer, { status: 200, headers });
  } catch (error) {
    console.error("[user/refunds/[id]/proof] failed:", error?.message || error);
    return NextResponse.json(
      { success: false, message: "Failed to load payment proof." },
      { status: 500 }
    );
  }
}
