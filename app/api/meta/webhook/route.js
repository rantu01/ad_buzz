import { NextResponse } from "next/server";
import { getMetaSettings } from "@/lib/metaSettingsModel";
import { isDuplicateWebhookEvent, removeWebhookEvents } from "@/lib/metaSyncState";
import { requestPrioritySync } from "@/lib/autoMetaFetch";
import { enqueueMetaSyncJob } from "@/lib/metaSyncJobs";
import { verifyWebhookSignature, isValidVerifyChallenge } from "@/lib/webhookAuth";

export const dynamic = "force-dynamic";

async function getVerifyToken() {
  return process.env.META_WEBHOOK_VERIFY_TOKEN || "";
}

async function getAppSecret() {
  if (process.env.META_APP_SECRET) return process.env.META_APP_SECRET;
  try {
    const settings = await getMetaSettings();
    return settings?.appSecret || "";
  } catch {
    return "";
  }
}

// GET — Meta webhook verification challenge.
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const verifyToken = await getVerifyToken();
  if (isValidVerifyChallenge({ mode, token, challenge }, verifyToken)) {
    console.log("[meta-webhook] Verification challenge accepted.");
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  if (mode === "subscribe") {
    console.warn("[meta-webhook] Verification failed: bad verify token.");
    return NextResponse.json({ success: false, message: "Invalid verify token" }, { status: 403 });
  }
  return NextResponse.json({ success: false, message: "Invalid verification request" }, { status: 400 });
}

// POST — receive Meta event notifications. Must return fast; all Graph API
// work happens asynchronously via the priority queue.
export async function POST(request) {
  const rawBody = await request.text();
  const appSecret = await getAppSecret();
  const signature = request.headers.get("x-hub-signature-256") || request.headers.get("x-hub-signature") || "";

  if (!verifyWebhookSignature(rawBody, signature, appSecret)) {
    console.warn("[meta-webhook] Rejected: invalid signature.");
    return NextResponse.json({ success: false, message: "Invalid signature" }, { status: 401 });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ success: false, message: "Invalid JSON" }, { status: 400 });
  }

  try {
    // Persist the deduplicated work before acknowledging Meta; the worker
    // runs only from the authenticated cron endpoint.
    await handleWebhookPayload(payload);
  } catch (error) {
    console.error("[meta-webhook] Queueing failed:", error.message);
    return NextResponse.json({ success: false, message: "Webhook event could not be queued" }, { status: 503 });
  }

  return NextResponse.json({ success: true });
}

async function handleWebhookPayload(payload) {
  const object = payload?.object;
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  console.log(`[meta-webhook] Received object=${object} entries=${entries.length}.`);

  if (object !== "ad_account") {
    console.log(`[meta-webhook] Ignoring non-ad_account object: ${object}.`);
    return;
  }

  const fieldsByAccount = new Map();
  const newlyDedupeKeys = [];
  let fullReconcile = false;

  const addAccountField = (id, field) => {
    if (!fieldsByAccount.has(id)) fieldsByAccount.set(id, new Set());
    if (field) fieldsByAccount.get(id).add(field);
  };

  try {
    for (const entry of entries) {
      const entryId = entry?.id ? String(entry.id) : null;
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const field = change?.field || "unknown";
        const time = entry?.time || Math.floor(Date.now() / 1000);
        const dedupeKey = `${entryId || "?" }:${field}:${time}:${JSON.stringify(change?.value || {}).slice(0, 80)}`;
        if (!await isDuplicateWebhookEvent(dedupeKey)) newlyDedupeKeys.push(dedupeKey);

        // Supported ad_account webhook fields are delivery triggers; refresh
        // the affected account from Meta rather than trusting webhook fields.
        const value = change?.value || {};
        const candidates = [entryId, value.ad_account_id, value.account_id, value.id]
          .map((v) => (v != null ? String(v) : ""))
          .filter(Boolean);
        let matched = false;
        for (const c of candidates) {
          const normalized = c.startsWith("act_") ? c : `act_${c.replace(/^act_/, "")}`;
          if (/^act_\d+$/.test(normalized)) {
            addAccountField(normalized, field);
            matched = true;
          }
        }
        if (matched) {
          console.log(`[meta-webhook] field=${field} account=${entryId || candidates[0] || "?"} queued.`);
        }
      }
      if (entryId) {
        const normalizedEntry = entryId.startsWith("act_") ? entryId : `act_${entryId.replace(/^act_/, "")}`;
        if (/^act_\d+$/.test(normalizedEntry)) {
          addAccountField(normalizedEntry, changes[0]?.field || "ad_account_update");
        }
      }
    }

    if (fieldsByAccount.size > 0) {
      await Promise.all(
        [...fieldsByAccount.entries()].map(([accountId, fieldSet]) =>
          requestPrioritySync([accountId], "webhook", { fields: [...fieldSet], dispatch: true })
        )
      );
    } else if (entries.length > 0) {
      fullReconcile = true;
      await enqueueMetaSyncJob({ type: "full_reconcile", source: "webhook-fallback", priority: 8 });
    }

    if (fullReconcile) console.log("[meta-webhook] No account id parsed; reconciliation queued.");
  } catch (error) {
    await removeWebhookEvents(newlyDedupeKeys).catch((cleanupError) => {
      console.error("[meta-webhook] Dedupe rollback failed:", cleanupError.message);
    });
    throw error;
  }
}
