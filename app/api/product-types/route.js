import { NextResponse } from "next/server";
import { requireCustomer } from "@/lib/apiAuth";
import { getAllProductTypes } from "@/lib/productTypeModel";

export async function GET(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });

    const productTypes = await getAllProductTypes({ activeOnly: true });
    return NextResponse.json({ success: true, productTypes });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to load product types" }, { status: 500 });
  }
}