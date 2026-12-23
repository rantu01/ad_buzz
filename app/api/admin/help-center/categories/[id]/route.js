import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { updateCategory, deleteCategory } from "@/lib/helpCenterModel";

export async function PUT(request, { params }) {
  try {
    const body = await request.json();
    const auth = await requireAdminSection(request, "help_center_categories", "update", "update help center categories", {
      legacyUid: body?.callerUid,
    });
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const { id } = await params;
    const cat = await updateCategory(id, body);
    if (!cat) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true, category: cat });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const body = await request.json().catch(() => ({}));
    const auth = await requireAdminSection(request, "help_center_categories", "delete", "delete help center categories", {
      legacyUid: body?.callerUid,
    });
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const { id } = await params;
    const res = await deleteCategory(id);
    if (!res.ok) {
      return NextResponse.json({ success: false, message: res.reason === "has_articles" ? `Category has ${res.count} articles` : "Failed" }, { status: 409 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
