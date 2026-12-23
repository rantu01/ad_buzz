import { authFailure, handleError, ok } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
import { getIntegrationStatus } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_integration", "read", "view advertising integration");
    if (!auth.ok) return authFailure(auth);
    return ok(await getIntegrationStatus());
  } catch (error) {
    return handleError(error);
  }
}
