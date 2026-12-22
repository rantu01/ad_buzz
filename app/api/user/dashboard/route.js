import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { USER_PROJECTION } from "@/lib/projections";
import { getSettings } from "@/lib/siteSettingsModel";
import {
  getAccountCurrency,
  getUsdtRateFromSettings,
  normalizeCustomerType,
} from "@/lib/currency";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const uid = searchParams.get("uid");

    if (!uid) {
      return NextResponse.json(
        { success: false, message: "uid is required." },
        { status: 400 }
      );
    }

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB_NAME || "ad_buzz");

    const [user, settings] = await Promise.all([
      db.collection("users").findOne({ uid }, { projection: USER_PROJECTION }),
      getSettings(),
    ]);
    const customerType = normalizeCustomerType(user?.customerType);

    return NextResponse.json({
      success: true,
      dashboard: {
        uid: user?.uid || uid,
        availableBalance: user?.availableBalance || 0,
        totalEarned: user?.totalEarned || 0,
        role: user?.role || "customer",
        accountStatus: user?.accountStatus || "active",
        accountType: user?.accountType || "main",
        customerType,
        accountCurrency: getAccountCurrency(customerType),
        usdtRate: getUsdtRateFromSettings(settings),
        isDemoAccount: Boolean(user?.isDemoAccount || user?.accountType === "demo"),
        displayName: user?.displayName || "",
        email: user?.email || "",
        dollarRate: user?.dollarRate || null,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error.message || "Failed to load dashboard." },
      { status: 500 }
    );
  }
}
