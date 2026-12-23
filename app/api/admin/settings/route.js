import { NextResponse } from "next/server";
import { requireAdminSection } from "@/lib/apiAuth";
import { getSettings, upsertSettings } from "@/lib/siteSettingsModel";
import { validateUsdtRate } from "@/lib/currency";

export async function GET(request) {
  try {
    const auth = await requireAdminSection(request, "settings", "read", "view settings");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }

    const settings = await getSettings();
    return NextResponse.json({
      success: true,
      settings: settings || null,
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const auth = await requireAdminSection(request, "settings", "update", "update settings");
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }

    const body = await request.json();
    const { siteName, primaryColor, secondaryColor, logo, dollarRate, usdtRate } = body;

    let normalizedUsdtRate;
    if (usdtRate !== undefined) {
      const validation = validateUsdtRate(usdtRate);
      if (!validation.ok) {
        return NextResponse.json({ success: false, message: validation.message }, { status: 400 });
      }
      normalizedUsdtRate = validation.value;
    }

    const result = await upsertSettings({
      siteName,
      primaryColor,
      secondaryColor,
      logo,
      dollarRate,
      usdtRate: normalizedUsdtRate,
    });

    return NextResponse.json({ success: true, settings: result });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
