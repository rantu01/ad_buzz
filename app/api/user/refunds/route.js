import { NextResponse } from "next/server";
import { requireCustomer } from "@/lib/apiAuth";
import {
  createRefundClaim,
  getUserRefundSummary,
  getUserRefunds,
} from "@/lib/refundModel";
import { notifyRefundClaim } from "@/lib/refundNotifications";
import { getUserByUid } from "@/lib/userModel";
import { isWalletFrozen, hasWalletPermission } from "@/lib/walletConstants";

function authError(auth) {
  return NextResponse.json(
    { success: false, message: auth.message, code: auth.code },
    { status: auth.status }
  );
}

function errorResponse(error, fallbackMessage) {
  const status = Number.isInteger(error?.status) ? error.status : 500;
  if (status >= 500) {
    console.error("[user/refunds] request failed:", error?.message || error);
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

// Customer refund history. Identity always comes from the verified token, so
// a customer can only ever read their own claims.
export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authError(auth);

    const { searchParams } = new URL(request.url);

    if (searchParams.has("summary")) {
      const summary = await getUserRefundSummary(auth.uid, { user: auth.user });
      return NextResponse.json({ success: true, ...summary });
    }

    const result = await getUserRefunds(auth.uid, {
      status: searchParams.get("status"),
      type: searchParams.get("type"),
      search: searchParams.get("search"),
      dateFrom: searchParams.get("dateFrom"),
      dateTo: searchParams.get("dateTo"),
      page: searchParams.get("page"),
      limit: searchParams.get("limit"),
      user: auth.user,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return errorResponse(error, "Failed to fetch refunds");
  }
}

export async function POST(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authError(auth);

    // Enforce wallet permissions
    const user = await getUserByUid(auth.uid);
    if (isWalletFrozen(user)) {
      return NextResponse.json(
        { success: false, message: "Your wallet is frozen. Please contact support.", code: "WALLET_FROZEN" },
        { status: 403 }
      );
    }
    if (!hasWalletPermission(user, "refund")) {
      return NextResponse.json(
        { success: false, message: "Refund requests are currently disabled for your wallet. Please contact support.", code: "REFUND_DISABLED" },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, message: "Invalid refund request payload." },
        { status: 400 }
      );
    }

    // Any client-supplied uid/email is ignored: the claim always belongs to
    // the verified session user.
    const result = await createRefundClaim({ uid: auth.uid, payload: body });
    if (!result.replayed) {
      await notifyRefundClaim({ refund: result.refund });
    }

    return NextResponse.json(
      {
        success: true,
        refund: result.refund,
        replayed: result.replayed,
        message: result.replayed
          ? "This refund request was already submitted."
          : "Refund request submitted successfully.",
      },
      { status: result.replayed ? 200 : 201 }
    );
  } catch (error) {
    return errorResponse(error, "Failed to create refund request");
  }
}
