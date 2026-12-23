import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { listCategories, createCategory, updateCategory, deleteCategory, categoriesCol } from "@/lib/helpCenterModel";

// Minimal projection for dropdown selectors (used by ArticleEditor, etc.)
const CATEGORY_SELECTOR_PROJECTION = { _id: 1, name: 1, slug: 1, isActive: 1 };

export async function GET(request) {
  try {
    const searchParams = request ? new URL(request.url).searchParams : null;
    const isLookup = searchParams?.get("lookup") === "1";

    // lookup=1 returns minimal fields for selectors — allowed for help_center_categories_read
    // OR help_center_articles_read (cross-section lookup from article editor)
    let auth;
    if (isLookup) {
      auth = await requireAdminSection(request, "help_center_categories", "read", "view help center categories");
      if (!auth.ok) {
        const altAuth = await requireAdminSection(request, "help_center_articles", "read", "view help center articles");
        if (!altAuth.ok) {
          return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
        }
        auth = altAuth;
      }
    } else {
      auth = await requireAdminSection(request, "help_center_categories", "read", "view help center categories");
      if (!auth.ok) {
        return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
      }
    }

    const col = await categoriesCol();
    const projection = isLookup ? CATEGORY_SELECTOR_PROJECTION : {};
    const cats = await col.find({}).project(projection).sort({ displayOrder: 1, name: 1 }).toArray();
    return NextResponse.json({ success: true, categories: cats });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const auth = await requireAdminSection(request, "help_center_categories", "create", "create help center categories", {
      legacyUid: body?.callerUid,
    });
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    if (!body.name || !body.name.trim()) {
      return NextResponse.json({ success: false, message: "Name required" }, { status: 400 });
    }
    const cat = await createCategory(body);
    return NextResponse.json({ success: true, category: cat });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
