import { NextResponse } from "next/server";
import { createRefundRequest, getRefundsByUid, countRefundsByUid, countRefundsByStatus, getRecentRefunds } from "@/lib/refundModel";
import { getUserByUid } from "@/lib/userModel";
import { getBankAccountsByUid } from "@/lib/bankAccountModel";
import { getDepositsByUid } from "@/lib/depositModel";
import { formatDate } from "@/lib/dateFormat";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const uid = searchParams.get("uid");
    const status = searchParams.get("status");
    const type = searchParams.get("type");
    const search = searchParams.get("search");

    if (!uid) {
      return NextResponse.json({ success: false, message: "UID required" }, { status: 400 });
    }

    // If summary is requested
    if (searchParams.has("summary")) {
      const { pending, approved, rejected, total } = await countRefundsByStatus(uid);
      return NextResponse.json({ success: true, pending, approved, rejected, total });
    }

    const refunds = await getRefundsByUid(uid, { status, type, search });
    return NextResponse.json({ success: true, refunds });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to fetch refunds" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { uid, email, amount, type, bankAccountId, depositId, reason } = body;

    if (!uid || !email || !amount || !type) {
      return NextResponse.json({ success: false, message: "Missing required fields: uid, email, amount, type" }, { status: 400 });
    }

    // Validate amount is positive
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      return NextResponse.json({ success: false, message: "Invalid amount" }, { status: 400 });
    }

    // Check for duplicate refund requests (pending status)
    const existingPending = await countRefundsByUid(uid, { status: "pending" });
    if (existingPending > 0) {
      return NextResponse.json({ success: false, message: "You already have a pending refund request. Please wait for it to be processed." }, { status: 400 });
    }

    // Validate based on type
    if (type === "wallet_balance") {
      // Verify amount doesn't exceed available balance
      const user = await getUserByUid(uid);
      if (!user) {
        return NextResponse.json({ success: false, message: "User not found" }, { status: 404 });
      }
      if (numericAmount > (user.availableBalance || 0)) {
        return NextResponse.json({ success: false, message: "Refund amount exceeds available wallet balance" }, { status: 400 });
      }
    } else if (type === "one_deposit") {
      if (!depositId) {
        return NextResponse.json({ success: false, message: "Deposit ID is required for one deposit refund" }, { status: 400 });
      }
      const deposit = await getDepositById(depositId);
      if (!deposit) {
        return NextResponse.json({ success: false, message: "Deposit not found" }, { status: 404 });
      }
      if (deposit.uid !== uid) {
        return NextResponse.json({ success: false, message: "Deposit does not belong to this user" }, { status: 400 });
      }
      // Check if deposit can be refunded (status should be approved/credited)
      if (deposit.status !== "approved") {
        return NextResponse.json({ success: false, message: "Only approved deposits can be refunded" }, { status: 400 });
      }
    }

    // Create the refund request
    const refund = await createRefundRequest({
      uid,
      email,
      amount,
      type,
      bankAccountId,
      depositId,
      reason,
    });

    return NextResponse.json({ success: true, refund });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to create refund request" }, { status: 500 });
  }
}