import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/apiAuth";
import { PERMISSIONS } from "@/lib/permissions";
import { getWalletDetail, adjustWalletBalance, updateWalletPermissions, setWalletFrozen } from "@/lib/walletModel";

export async function GET(request, { params }) {
  try {
    const auth = await requireAdmin(request, [PERMISSIONS.VIEW_WALLETS, PERMISSIONS.MANAGE_WALLETS], "view wallet details");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message, code: auth.code }, { status: auth.status });
    }

    const { uid } = await params;
    if (!uid) {
      return NextResponse.json({ success: false, message: "Wallet UID required" }, { status: 400 });
    }

    const wallet = await getWalletDetail(uid);
    if (!wallet) {
      return NextResponse.json({ success: false, message: "Wallet not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, wallet });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to fetch wallet details" },
      { status: 500 }
    );
  }
}

export async function PATCH(request, { params }) {
  try {
    const auth = await requireAdmin(request, PERMISSIONS.MANAGE_WALLETS, "manage wallets");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message, code: auth.code }, { status: auth.status });
    }

    const { uid } = await params;
    if (!uid) {
      return NextResponse.json({ success: false, message: "Wallet UID required" }, { status: 400 });
    }

    const body = await request.json();
    const { action, ...data } = body;

    const actor = {
      uid: auth.uid,
      name: auth.user?.displayName || auth.user?.email || "Admin",
      email: auth.user?.email || "",
      role: auth.role,
    };

    let result;
    switch (action) {
      case "adjust_balance": {
        const { amount, action: adjustAction, reason } = data;
        if (!adjustAction || !["credit", "debit", "set"].includes(adjustAction)) {
          return NextResponse.json({ success: false, message: "Invalid adjustment action" }, { status: 400 });
        }
        if (amount === undefined || amount === null || amount === "") {
          return NextResponse.json({ success: false, message: "Amount required" }, { status: 400 });
        }
        result = await adjustWalletBalance({ uid, action: adjustAction, amount, reason, actor });
        break;
      }
      case "update_permissions": {
        const { permissions } = data;
        if (!permissions || typeof permissions !== "object") {
          return NextResponse.json({ success: false, message: "Permissions object required" }, { status: 400 });
        }
        result = await updateWalletPermissions({ uid, permissions, actor });
        break;
      }
      case "set_status": {
        const { status, reason } = data; // status: "active" | "frozen"
        if (!["active", "frozen"].includes(status)) {
          return NextResponse.json({ success: false, message: "Invalid status" }, { status: 400 });
        }
        result = await setWalletFrozen({ uid, frozen: status === "frozen", actor, reason });
        break;
      }
      default:
        return NextResponse.json({ success: false, message: "Unknown action" }, { status: 400 });
    }

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Operation failed" },
      { status: 500 }
    );
  }
}