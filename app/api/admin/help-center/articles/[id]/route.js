import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { getArticleById, updateArticle, deleteArticle } from "@/lib/helpCenterModel";
import { sanitizeHtml } from "@/lib/sanitizeHtml";

export async function GET(request, { params }) {
  try {
    const auth = await requireAdminSection(request, "help_center_articles", "read", "view help center articles");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const { id } = await params;
    const article = await getArticleById(id);
    if (!article) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true, article });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(request, { params }) {
  try {
    const body = await request.json();
    const auth = await requireAdminSection(request, "help_center_articles", "update", "update help center articles", {
      legacyUid: body?.callerUid,
    });
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const { id } = await params;

    const payload = { ...body };
    if (payload.content !== undefined) payload.content = sanitizeHtml(payload.content);
    // remove callerUid from update
    delete payload.callerUid;

    const article = await updateArticle(id, payload);
    if (!article) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true, article });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const body = await request.json().catch(() => ({}));
    const auth = await requireAdminSection(request, "help_center_articles", "delete", "delete help center articles", {
      legacyUid: body?.callerUid,
    });
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const { id } = await params;
    const ok = await deleteArticle(id);
    if (!ok) return NextResponse.json({ success: false, message: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
