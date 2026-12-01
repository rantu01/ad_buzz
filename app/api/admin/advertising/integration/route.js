import { requireStaff, authFailure, handleError, ok } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { getIntegrationStatus } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_META_API);
    if (!auth.ok) return authFailure(auth);
    return ok(await getIntegrationStatus());
  } catch (error) {
    return handleError(error);
  }
}
