import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { updateAdAccount } from "@/lib/adAccountModel";
import { requireCustomer } from "@/lib/apiAuth";
import { isStaffRole } from "@/lib/permissions";

const DB_NAME = process.env.MONGODB_DB_NAME || "ad_buzz";

export async function PATCH(request) {
  try {
    const auth = await requireCustomer(request);
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, message: auth.message, ...(auth.code ? { code: auth.code } : {}) },
        { status: auth.status || 401 }
      );
    }

    const { uid: requestedUid, accountId, name } = await request.json();

    if (!accountId || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ success: false, message: "accountId and a name are required" }, { status: 400 });
    }
    if (requestedUid && requestedUid !== auth.uid && !isStaffRole(auth.role)) {
      return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 });
    }
    const uid = requestedUid && isStaffRole(auth.role) ? requestedUid : auth.uid;
    if (!ObjectId.isValid(accountId)) {
      return NextResponse.json({ success: false, message: "Invalid accountId" }, { status: 400 });
    }

    const trimmedName = name.trim().slice(0, 120);

    const client = await clientPromise;
    const db = client.db(DB_NAME);
    const account = await db.collection("adAccounts").findOne({
      _id: new ObjectId(accountId),
      uid,
      unassignedAt: null,
    });
    if (!account) {
      return NextResponse.json({ success: false, message: "Ad account not found" }, { status: 404 });
    }

    // displayName is the user-owned label; it takes precedence over the
    // name synced from Meta so a rename survives the next Meta refresh.
    const updated = await updateAdAccount(accountId, {
      name: trimmedName,
      metaAccountName: trimmedName,
      displayName: trimmedName,
    });

    return NextResponse.json({ success: true, message: "Ad account renamed.", adAccount: updated });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Rename failed" }, { status: 500 });
  }
}
