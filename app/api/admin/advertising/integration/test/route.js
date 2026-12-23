import { authFailure, handleError, ok } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
import { testMetaConnection } from "@/lib/advertising/metaClient";
import { createAdvertisingSyncLog } from "@/lib/advertising/models";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const auth = await requireAdminSection(request, "advertising_integration", "update", "test advertising integration connection");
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
