import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { requireAdminSection } from "@/lib/apiAuth";
import { getAllProductTypes, findProductType, getCollection } from "@/lib/productTypeModel";

function unauthorized(auth) {
  return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
}

function normalizedStatus(value) {
  const status = String(value || "active").trim().toLowerCase();
  return ["active", "inactive"].includes(status) ? status : null;
}

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "product_types", "read", "view product types");
    if (!auth.ok) return unauthorized(auth);
    return NextResponse.json({ success: true, productTypes: await getAllProductTypes() });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to load product types." }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const auth = await requireAdminSection(request, "product_types", "create", "create product types");
    if (!auth.ok) return unauthorized(auth);
    const body = await request.json().catch(() => ({}));
    const name = String(body.name || "").trim();
    const status = normalizedStatus(body.status);
    if (!name || name.length > 120 || !status) {
      return NextResponse.json({ success: false, message: "Enter a product type name (up to 120 characters) and a valid status." }, { status: 400 });
    }
    const duplicate = await findProductType(name, { activeOnly: false });
    if (duplicate) {
      return NextResponse.json({ success: false, message: "A product type with this name already exists." }, { status: 409 });
    }
    const collection = await getCollection();
    const result = await collection.insertOne({ name, status, createdAt: new Date(), updatedAt: new Date() });
    return NextResponse.json({
      success: true,
      productType: { id: String(result.insertedId), name, status },
    }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to create product type." }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const auth = await requireAdminSection(request, "product_types", "update", "update product types");
    if (!auth.ok) return unauthorized(auth);
    const body = await request.json().catch(() => ({}));
    const id = String(body.id || "");
    const name = String(body.name || "").trim();
    const status = normalizedStatus(body.status);
    if (!ObjectId.isValid(id) || !name || name.length > 120 || !status) {
      return NextResponse.json({ success: false, message: "Enter a valid product type ID, name, and status." }, { status: 400 });
    }
    const duplicate = await findProductType(name, { activeOnly: false });
    if (duplicate && duplicate.id !== id) {
      return NextResponse.json({ success: false, message: "A product type with this name already exists." }, { status: 409 });
    }
    const collection = await getCollection();
    const result = await collection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { name, status, updatedAt: new Date() } }
    );
    if (!result.matchedCount) {
      return NextResponse.json({ success: false, message: "Product type not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, productType: { id, name, status } });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to update product type." }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const auth = await requireAdminSection(request, "product_types", "delete", "delete product types");
    if (!auth.ok) return unauthorized(auth);
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ success: false, message: "A valid product type ID is required." }, { status: 400 });
    }
    const collection = await getCollection();
    const result = await collection.deleteOne({ _id: new ObjectId(id) });
    if (!result.deletedCount) {
      return NextResponse.json({ success: false, message: "Product type not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to delete product type." }, { status: 500 });
  }
}
