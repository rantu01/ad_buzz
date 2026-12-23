import { authFailure, handleError, readParams, ok } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
import { getAdvertisingSyncLogs } from "@/lib/advertising/models";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_sync_logs", "read", "view advertising sync logs");
    if (!auth.ok) return authFailure(auth);
    const params = readParams(request);
    const { searchParams } = new URL(request.url);
    const result = await getAdvertisingSyncLogs({
      type: searchParams.get("type") || "all",
      status: searchParams.get("status") || "all",
      metaAccountId: searchParams.get("accountId") || "all",
      q: params.q,
      from: searchParams.get("from") || "",
      to: searchParams.get("to") || "",
      page: params.page,
      limit: params.limit,
    });
    return ok(result);
  } catch (error) {
    return handleError(error);
  }
}
