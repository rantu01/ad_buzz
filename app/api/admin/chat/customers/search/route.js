import { NextResponse } from "next/server";
import { getUserByUid } from "@/lib/userModel";
import { isStaffRole } from "@/lib/permissions";
import clientPromise from "@/lib/mongodb";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const uid = searchParams.get("uid");
    const search = String(searchParams.get("search") || "").trim();
    const limit = Number(searchParams.get("limit") || 30);

    if (!uid) {
      return NextResponse.json({ success: false, message: "uid required" }, { status: 400 });
    }

    const user = await getUserByUid(uid);
    if (!user || !isStaffRole(user.role)) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 403 });
    }

    const client = await clientPromise;
    const db = client.db(DB_NAME);

    const filter = { role: "customer" };
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { displayName: { $regex: escaped, $options: "i" } },
        { email: { $regex: escaped, $options: "i" } },
        { uid: { $regex: escaped, $options: "i" } },
        { customId: { $regex: escaped, $options: "i" } },
      ];
    }

    const safeLimit = Math.min(Math.max(1, Math.floor(Number(limit) || 30)), 100);
    const customers = await db.collection("users")
      .find(filter)
      .project({ uid: 1, displayName: 1, email: 1, customId: 1, avatar: 1 })
      .sort({ displayName: 1 })
      .limit(safeLimit)
      .toArray();

    return NextResponse.json({
      success: true,
      customers: customers.map((c) => ({
        uid: c.uid,
        displayName: c.displayName || c.email || "Customer",
        email: c.email || "",
        customId: c.customId || "",
        avatar: c.avatar || null,
      })),
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}