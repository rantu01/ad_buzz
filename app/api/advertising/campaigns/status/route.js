import { requireCustomer, authFailure, handleError, ok, fail } from "@/lib/advertising/http";
import { assertCustomerAccount, invalidateAdvertisingCaches } from "@/lib/advertising/service";
import { updateCampaignStatus } from "@/lib/advertising/metaClient";
import { createAdvertisingSyncLog } from "@/lib/advertising/models";
import { checkManualThrottle } from "@/lib/metaApiService";

export const dynamic = "force-dynamic";

const CAMPAIGN_STATUS_THROTTLE_MS = 5000;

// Campaign status is changed ONLY after Meta confirms the update. There is no
// optimistic UI update and no write to any existing business collection.
export async function POST(request) {
  const startedAt = new Date();
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) return authFailure(auth);
    const body = await request.json().catch(() => ({}));
    const { accountId, campaignId, status } = body;

    const access = await assertCustomerAccount(auth.uid, accountId);
    if (!access.ok) return fail(access.message, access.status);
    const cleanCampaignId = String(campaignId || "").replace(/[^\d]/g, "");
    if (!campaignId || !cleanCampaignId) {
      return fail("A valid campaign id is required.", 400);
    }
    if (!["ACTIVE", "PAUSED"].includes(String(status || "").toUpperCase())) {
      return fail("Only ACTIVE and PAUSED statuses are supported.", 400);
    }

    const throttle = await checkManualThrottle(
      `campaign:status:${auth.uid}:${cleanCampaignId}`,
      CAMPAIGN_STATUS_THROTTLE_MS
    );
    if (throttle.throttled) {
      return fail(`Please wait ${throttle.waitSec}s before updating this campaign again.`, 429);
    }

    const result = await updateCampaignStatus(cleanCampaignId, status, access.account.metaAccountId);
    await invalidateAdvertisingCaches({ uid: auth.uid, accountId: access.account.metaAccountId }).catch(() => null);
    await createAdvertisingSyncLog({
      type: "campaign_status",
      status: "success",
      scope: "customer",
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
      scope: "customer",
      error: error?.message || "Campaign status update failed",
      durationMs: Date.now() - startedAt.getTime(),
      startedAt,
    }).catch(() => null);
    return handleError(error);
  }
}
