import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getAuthenticatedUser, requireAdmin } from "@/lib/apiAuth";
import { getAllPlatforms, getPlatformsCollection } from "@/lib/platformModel";
import { hasPermission, isStaffRole, PERMISSIONS } from "@/lib/permissions";

function unauthorized(auth) {
  return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
}

async function requirePlatformRead(request) {
  const auth = await getAuthenticatedUser(request);
  if (!auth.ok) return auth;
  if (!isStaffRole(auth.role)) {
    return { ok: false, status: 403, message: "Admin access required." };
  }
  if (auth.role !== "admin" && auth.role !== "director") {
    const canView = hasPermission(auth.role, PERMISSIONS.VIEW_AD_ACCOUNT_REQUESTS, auth.overrides);
    const canManage = hasPermission(auth.role, PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS, auth.overrides);
    if (!canView && !canManage) {
      return { ok: false, status: 403, message: "You do not have permission to manage platforms." };
    }
  }
  return auth;
}

function normalizedStatus(value) {
  const status = String(value || "active").trim().toLowerCase();
  return ["active", "inactive"].includes(status) ? status : null;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function platformIdFilter(id) {
  return { _id: ObjectId.isValid(id) ? new ObjectId(id) : id };
}

export async function GET(request) {
  try {
    const auth = await requirePlatformRead(request);
    if (!auth.ok) return unauthorized(auth);
    return NextResponse.json({ success: true, platforms: await getAllPlatforms() });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to load platforms." }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const auth = await requireAdmin(request, PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS);
    if (!auth.ok) return unauthorized(auth);
    const body = await request.json().catch(() => ({}));
    const name = String(body.name || "").trim();
    const status = normalizedStatus(body.status);
    if (!name || name.length > 120 || !status) {
      return NextResponse.json({ success: false, message: "Enter a platform name (up to 120 characters) and a valid status." }, { status: 400 });
    }

    const collection = await getPlatformsCollection();
    const duplicate = await collection.findOne({
      $or: ["platformName", "name", "label"].map((field) => ({
        [field]: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
      })),
    });
    if (duplicate) {
      return NextResponse.json({ success: false, message: "A platform with this name already exists." }, { status: 409 });
    }

    const id = new ObjectId();
    await collection.insertOne({
      _id: id,
      platformId: id.toString(),
      platformName: name,
      status,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return NextResponse.json({ success: true, platform: { id: id.toString(), name, status } }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to create platform." }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const auth = await requireAdmin(request, PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS);
    if (!auth.ok) return unauthorized(auth);
    const body = await request.json().catch(() => ({}));
    const id = String(body.id || "");
    const name = String(body.name || "").trim();
    const status = normalizedStatus(body.status);
    if (!id || !name || name.length > 120 || !status) {
      return NextResponse.json({ success: false, message: "Enter a valid platform ID, name, and status." }, { status: 400 });
    }

    const collection = await getPlatformsCollection();
    const duplicate = await collection.findOne({
      _id: { $ne: platformIdFilter(id)._id },
      $or: ["platformName", "name", "label"].map((field) => ({
        [field]: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
      })),
    });
    if (duplicate) {
      return NextResponse.json({ success: false, message: "A platform with this name already exists." }, { status: 409 });
    }
    const result = await collection.updateOne(
      platformIdFilter(id),
      { $set: { platformName: name, status, updatedAt: new Date() } }
    );
    if (!result.matchedCount) {
      return NextResponse.json({ success: false, message: "Platform not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, platform: { id, name, status } });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to update platform." }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const auth = await requireAdmin(request, PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS);
    if (!auth.ok) return unauthorized(auth);
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!id) {
      return NextResponse.json({ success: false, message: "A platform ID is required." }, { status: 400 });
    }
    const collection = await getPlatformsCollection();
    const result = await collection.deleteOne(platformIdFilter(id));
    if (!result.deletedCount) {
      return NextResponse.json({ success: false, message: "Platform not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to delete platform." }, { status: 500 });
  }
}
