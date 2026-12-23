import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { getFeedbackStats, listArticles } from "@/lib/helpCenterModel";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "help_center_feedback", "read", "view help center feedback");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }
    const { searchParams } = new URL(request.url);
    const articleId = searchParams.get("articleId");
    const stats = await getFeedbackStats({ articleId: articleId || null });
    const articles = await listArticles({ status: null, page: 1, limit: 1000, summaryOnly: true });
    const map = new Map(articles.items.map((a) => [String(a._id), a]));
    const rows = stats.map((s) => {
      const a = map.get(String(s._id));
      const total = s.total || 0;
      const pct = total > 0 ? Math.round((s.yes / total) * 100) : 0;
      return {
        articleId: String(s._id),
        title: a?.title || "Unknown",
        yes: s.yes,
        no: s.no,
        total,
        percentage: pct,
      };
    });
    // include articles with zero feedback? optional; include all articles
    const withFeedbackIds = new Set(rows.map((r) => r.articleId));
    for (const a of articles.items) {
      if (!withFeedbackIds.has(String(a._id))) {
        rows.push({ articleId: String(a._id), title: a.title, yes: 0, no: 0, total: 0, percentage: 0 });
      }
    }
    return NextResponse.json({ success: true, stats: rows });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
