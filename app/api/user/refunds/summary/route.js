import { NextResponse } from "next/server";
import { getRefundsByUid } from "@/lib/refundModel";
import { getUserByUid } from "@/lib/userModel";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const uid = searchParams.get("uid");

    if (!uid) {
      return NextResponse.json({ success: false, message: "UID required" }, { status: 400 });
    }

    // Get all refunds for this user
    const allRefunds = await getRefundsByUid(uid);

    // Get user's available balance
    const user = await getUserByUid(uid);
    const availableBalance = user ? user.availableBalance : 0;

    // Calculate summary stats
    const pending = allRefunds.filter((r) => r.status === "pending").length;
    const approved = allRefunds.filter((r) => r.status === "approved").length;
    const rejected = allRefunds.filter((r) => r.status === "rejected").length;
    const total = allRefunds.length;

    // Calculate amounts
    // Total amount pending review (pending status)
    const totalPendingAmount = allRefunds
      .filter((r) => r.status === "pending")
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);

    // Total amount sent to bank (approved wallet_balance refunds)
    const totalSentToBank = allRefunds
      .filter((r) => r.type === "wallet_balance" && r.status === "approved")
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);

    // Total amount back to wallet (completed wallet_balance refunds)
    const totalBackToWallet = allRefunds
      .filter((r) => r.type === "wallet_balance" && r.status === "completed")
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);

    return NextResponse.json({
      success: true,
      pending,
      approved,
      rejected,
      total,
      availableBalance,
      totalPendingAmount,
      totalSentToBank,
      totalBackToWallet,
      totalRefunds: total,
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to fetch refund summary" }, { status: 500 });
  }
}