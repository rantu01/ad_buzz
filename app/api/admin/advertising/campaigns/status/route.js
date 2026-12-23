import { authFailure, handleError, ok, fail } from "@/lib/advertising/http";
import { requireAdminSection } from "@/lib/apiAuth";
import { findAdminAccount, invalidateAdvertisingCaches } from "@/lib/advertising/service";
import { updateCampaignStatus } from "@/lib/advertising/metaClient";
import { createAdvertisingSyncLog } from "@/lib/advertising/models";
import { checkManualThrottle } from "@/lib/metaApiService";

export const dynamic = "force-dynamic";

const CAMPAIGN_STATUS_THROTTLE_MS = 5000;

export async function POST(request) {
  const startedAt = new Date();
  try {
    const auth = await requireAdminSection(request, "advertising_campaigns", "update", "update campaign status");
    if (!auth.ok) return authFailure(auth);
    const body = await request.json().catch(() => ({}));
    const access = await findAdminAccount(body.accountId);
    if (!access.ok) return fail(access.message, access.status);
    const cleanCampaignId = String(body.campaignId || "").replace(/[^\d]/g, "");
    if (!body.campaignId || !cleanCampaignId || !["ACTIVE", "PAUSED"].includes(String(body.status || "").toUpperCase())) {
      return fail("A valid campaign and status are required.", 400);
    }
    const throttle = await checkManualThrottle(
      `campaign:status:admin:${auth.uid}:${cleanCampaignId}`,
      CAMPAIGN_STATUS_THROTTLE_MS
    );
    if (throttle.throttled) {
      return fail(`Please wait ${throttle.waitSec}s before updating this campaign again.`, 429);
    }
    const result = await updateCampaignStatus(cleanCampaignId, body.status, access.account.metaAccountId);
    await invalidateAdvertisingCaches({ uid: auth.uid, accountId: access.account.metaAccountId }).catch(() => null);
    await createAdvertisingSyncLog({
      type: "campaign_status",
      status: "success",
      scope: "admin",
      metaAccountId: access.account.metaAccountId,
      uid: auth.uid,
      customerLabel: auth.user?.displayName || auth.user?.email || "",
      recordsFetched: 1,
      durationMs: Date.now() - startedAt.getTime(),
      startedAt,
    }).catch(() => null);
    return ok({ campaign: result, message: `Campaign ${result.status === "ACTIVE" ? "enabled" : "paused"} successfully.` });
  } catch (error) {
    await createAdvertisingSyncLog({
      type: "campaign_status",
      status: "error",
      scope: "admin",
      error: error?.message || "Campaign status update failed",
      durationMs: Date.now() - startedAt.getTime(),
      startedAt,
    }).catch(() => null);
    return handleError(error);
  }
}
