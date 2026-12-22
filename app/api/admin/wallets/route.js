import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { listWallets } from "@/lib/walletModel";

export async function GET(request) {
  try {
    // Authorization: admin/director or explicit wallet permissions
    const auth = await requireAdmin(request, [PERMISSIONS.VIEW_WALLETS, PERMISSIONS.MANAGE_WALLETS], "view wallets");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message, code: auth.code }, { status: auth.status });
    }

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "all";
    const customerType = searchParams.get("customerType") || "all";
    const sort = searchParams.get("sort") || "newest";
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "20");

    const result = await listWallets({ search, status, customerType, sort, page, limit });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to fetch wallets" },
      { status: 500 }
    );
  }
}