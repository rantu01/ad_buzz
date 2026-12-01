import { requireStaff, authFailure, handleError, ok, fail } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { getAdvertisingConfig, updateAdvertisingConfig } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.VIEW_META_API);
    if (!auth.ok) return authFailure(auth);
    return ok({ settings: await getAdvertisingConfig() });
  } catch (error) {
    return handleError(error);
  }
}

export async function PUT(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.MANAGE_SETTINGS);
    if (!auth.ok) return authFailure(auth);
    const body = await request.json().catch(() => ({}));
    if (!body || typeof body !== "object") return fail("Invalid settings payload.", 400);
    await updateAdvertisingConfig(body, auth.user);
    return ok({ settings: await getAdvertisingConfig(), message: "Advertising settings saved." });
  } catch (error) {
    return handleError(error);
  }
}
