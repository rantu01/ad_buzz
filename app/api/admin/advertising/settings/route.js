import { authFailure, handleError, ok, fail } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
import { getAdvertisingConfig, updateAdvertisingConfig } from "@/lib/advertising/service";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_settings", "read", "view advertising settings");
    if (!auth.ok) return authFailure(auth);
    return ok({ settings: await getAdvertisingConfig() });
  } catch (error) {
    return handleError(error);
  }
}

export async function PUT(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_settings", "update", "update advertising settings");
    if (!auth.ok) return authFailure(auth);
    const body = await request.json().catch(() => ({}));
    if (!body || typeof body !== "object") return fail("Invalid settings payload.", 400);
    await updateAdvertisingConfig(body, auth.user);
    return ok({ settings: await getAdvertisingConfig(), message: "Advertising settings saved." });
  } catch (error) {
    return handleError(error);
  }
}
