import { requireStaff, authFailure, handleError, fail, ok } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { getAdCreativeView } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_AD_INSIGHTS);
    if (!auth.ok) return authFailure(auth);
    const { searchParams } = new URL(request.url);
    const data = await getAdCreativeView({
      staff: true,
      accountId: searchParams.get("accountId") || "",
      adId: searchParams.get("adId") || "",
    });
    if (data?.ok === false) return fail(data.message, data.status);
    return ok(data);
  } catch (error) {
    return handleError(error);
  }
}
