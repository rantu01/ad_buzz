import { requireStaff, authFailure, handleError, ok } from "@/lib/advertising/http";
import { PERMISSIONS } from "@/lib/permissions";
import { testMetaConnection } from "@/lib/advertising/metaClient";
import { createAdvertisingSyncLog } from "@/lib/advertising/models";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const auth = await requireStaff(request, PERMISSIONS.MANAGE_META_API);
    if (!auth.ok) return authFailure(auth);
    const result = await testMetaConnection();
    await createAdvertisingSyncLog({
      type: "connection_test",
      status: result.connected ? "success" : "error",
      scope: "integration",
      error: result.connected ? null : result.message,
      recordsFetched: 0,
    }).catch(() => null);
    return ok({ connection: result });
  } catch (error) {
    return handleError(error);
  }
}
