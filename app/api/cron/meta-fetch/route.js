import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getMetaSettings } from "@/lib/metaSettingsModel";
import { startAutoMetaFetch, runFullReconcile } from "@/lib/autoMetaFetch";
import { initializeIndexes } from "@/lib/indexes";

function checkCronAuth(request) {
  const secret = process.env.CRON_SECRET || "";
  if (!secret) {
    return { ok: false, status: 503, message: "CRON_SECRET is not configured on the server" };
  }
  const authHeader = request.headers.get("authorization") || "";
  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const actual = Buffer.from(authHeader, "utf8");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return { ok: false, status: 401, message: "Unauthorized" };
  }
  return { ok: true };
}

startAutoMetaFetch();
initializeIndexes();

export async function POST(request) {
  try {
    const auth = checkCronAuth(request);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }

    const settings = await getMetaSettings();
    if (!settings?.accessToken || !settings?.businessManagerId) {
      return NextResponse.json({
        success: false,
        message: "Meta API not configured. Please configure in Meta API Settings first.",
      });
    }

    const result = await runFullReconcile("cron");
    if (result.skipped) {
      return NextResponse.json({ success: false, ...result }, { status: result.reason === "locked" ? 429 : 200 });
    }

    return NextResponse.json({
      success: true,
      count: result.accountCount || 0,
      created: result.created?.length || 0,
      updated: result.updated?.length || 0,
      deleted: result.deleted?.length || 0,
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
