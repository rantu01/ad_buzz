import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import {
  getAllPaymentMethods,
  getPaymentMethodById,
  createPaymentMethod,
  updatePaymentMethod,
  deletePaymentMethod,
} from "@/lib/paymentMethodModel";

const CACHE_TTL_MS = 15_000;
let methodsCache = null;
let methodsCachedAt = 0;
let methodsInflight = null;

function invalidateMethodsCache() {
  methodsCache = null;
  methodsCachedAt = 0;
}

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "payment_methods", "read", "view payment methods");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const id = new URL(request.url).searchParams.get("id");
    if (id) {
      const method = await getPaymentMethodById(id);
      if (!method) {
        return NextResponse.json(
          { success: false, message: "Payment method not found." },
          { status: 404 }
        );
      }
      return NextResponse.json({ success: true, method });
    }

    if (methodsCache && Date.now() - methodsCachedAt < CACHE_TTL_MS) {
      return NextResponse.json({ success: true, methods: methodsCache });
    }
    if (!methodsInflight) {
      methodsInflight = getAllPaymentMethods().finally(() => {
        methodsInflight = null;
      });
    }
    const methods = await methodsInflight;
    methodsCache = methods;
    methodsCachedAt = Date.now();
    return NextResponse.json({ success: true, methods });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to fetch payment methods." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const auth = await requireAdminSection(request, "payment_methods", "create", "create payment methods");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const body = await request.json();
    const { type } = body;

    if (type === "mobile-banking") {
      if (!body.walletName || !body.walletNo || !body.accountType) {
        return NextResponse.json(
          { success: false, message: "Wallet Name, Wallet No, and Account Type are required." },
          { status: 400 }
        );
      }
    } else if (type === "crypto-wallet") {
      if (!body.network || !body.currency || !body.address) {
        return NextResponse.json(
          { success: false, message: "Network, Currency, and Address are required." },
          { status: 400 }
        );
      }
    } else {
      if (!body.bankName || !body.accountName || !body.accountNumber || !body.branch) {
        return NextResponse.json(
          { success: false, message: "Bank Name, Account Name, Account Number, and Branch are required." },
          { status: 400 }
        );
      }
    }

    const method = await createPaymentMethod(body);
    invalidateMethodsCache();
    return NextResponse.json({ success: true, method }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to create payment method." },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const auth = await requireAdminSection(request, "payment_methods", "update", "update payment methods");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const body = await request.json();
    const { id, ...updates } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, message: "Payment method ID is required." },
        { status: 400 }
      );
    }

    // Remove undefined fields so they don't overwrite with null
    Object.keys(updates).forEach((key) => {
      if (updates[key] === undefined) delete updates[key];
    });
    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { success: false, message: "No fields to update." },
        { status: 400 }
      );
    }

    const method = await updatePaymentMethod(id, updates);
    invalidateMethodsCache();
    return NextResponse.json({ success: true, method });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to update payment method." },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const auth = await requireAdminSection(request, "payment_methods", "delete", "delete payment methods");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { success: false, message: "Payment method ID is required." },
        { status: 400 }
      );
    }

    await deletePaymentMethod(id);
    invalidateMethodsCache();
    return NextResponse.json({ success: true, message: "Payment method deleted." });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to delete payment method." },
      { status: 500 }
    );
  }
}
