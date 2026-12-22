import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { getWalletTransactions } from "@/lib/walletModel";

export async function GET(request, { params }) {
  try {
    const auth = await requireAdmin(request, [PERMISSIONS.VIEW_WALLETS, PERMISSIONS.MANAGE_WALLETS], "view wallet transactions");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message, code: auth.code }, { status: auth.status });
    }

    const { uid } = await params;
    if (!uid) {
      return NextResponse.json({ success: false, message: "Wallet UID required" }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") || "all";
    const direction = searchParams.get("direction") || "all";
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;
    const search = searchParams.get("search") || "";
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "25");

    const result = await getWalletTransactions({
      uid,
      type,
      direction,
      startDate,
      endDate,
      search,
      page,
      limit,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to fetch transactions" },
      { status: 500 }
    );
  }
}