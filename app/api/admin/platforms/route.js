import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getAuthenticatedUser, requireAdmin } from "@/lib/apiAuth";
import {
  getAllPlatforms,
  getPlatformsCollection,
  savePlatformLogo,
  deletePlatformLogo,
} from "@/lib/platformModel";
import { hasPermission, isStaffRole, PERMISSIONS } from "@/lib/permissions";

function unauthorized(auth) {
  return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
}

function errorResponse(error, fallbackMessage) {
  const status = Number.isInteger(error?.status) ? error.status : 500;
  if (status >= 500) {
    console.error("[admin/platforms] failed:", error?.message || error);
  }
  return NextResponse.json(
    { success: false, message: error?.message || fallbackMessage, ...(error?.code ? { code: error.code } : {}) },
    { status }
  );
}

// Accepts both JSON (existing clients) and multipart/form-data (logo uploads).
async function readPlatformPayload(request) {
  const contentType = String(request.headers.get("content-type") || "");
  if (contentType.startsWith("multipart/form-data")) {
    const formData = await request.formData();
    return {
      id: String(formData.get("id") || ""),
      name: String(formData.get("name") || "").trim(),
      status: String(formData.get("status") || ""),
      removeLogo: String(formData.get("removeLogo") || "").toLowerCase() === "true",
      file: formData.get("file"),
    };
  }
  const body = await request.json().catch(() => ({}));
  return {
    id: String(body.id || ""),
    name: String(body.name || "").trim(),
    status: String(body.status || ""),
    removeLogo: Boolean(body.removeLogo),
    file: null,
  };
}

function hasUploadedFile(value) {
  return value && typeof value !== "string" && typeof value.arrayBuffer === "function";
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
    const { name, status, file } = await readPlatformPayload(request);
    if (!name || name.length > 120 || !normalizedStatus(status)) {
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

    let logoId = null;
    if (hasUploadedFile(file)) {
      const saved = await savePlatformLogo({
        platformId: id.toString(),
        file,
        uploadedBy: { uid: auth.uid, name: auth.user?.name, email: auth.user?.email },
      });
      await collection.updateOne({ _id: id }, { $set: { platformLogo: saved.id } });
      logoId = saved.id;
    }

    return NextResponse.json({ success: true, platform: { id: id.toString(), name, status, logo: logoId || null } }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Failed to create platform.");
  }
}

export async function PUT(request) {
  try {
    const auth = await requireAdmin(request, PERMISSIONS.MANAGE_AD_ACCOUNT_REQUESTS);
    if (!auth.ok) return unauthorized(auth);
    const { id, name, status, removeLogo, file } = await readPlatformPayload(request);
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

    const existing = await collection.findOne(platformIdFilter(id));
    if (!existing) {
      return NextResponse.json({ success: false, message: "Platform not found." }, { status: 404 });
    }

    let logoId = existing.platformLogo || null;
    const updates = { platformName: name, status, updatedAt: new Date() };
    if (hasUploadedFile(file)) {
      // Replacing an existing logo: remove the previously stored image first.
      if (logoId) await deletePlatformLogo(id);
      const saved = await savePlatformLogo({
        platformId: id,
        file,
        uploadedBy: { uid: auth.uid, name: auth.user?.name, email: auth.user?.email },
      });
      updates.platformLogo = saved.id;
      logoId = saved.id;
    } else if (removeLogo && logoId) {
      await deletePlatformLogo(id);
      updates.platformLogo = null;
      logoId = null;
    }
    await collection.updateOne(platformIdFilter(id), { $set: updates });

    return NextResponse.json({ success: true, platform: { id, name, status, logo: logoId || null } });
  } catch (error) {
    return errorResponse(error, "Failed to update platform.");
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
    const existing = await collection.findOne(platformIdFilter(id));
    if (!existing) {
      return NextResponse.json({ success: false, message: "Platform not found." }, { status: 404 });
    }
    if (existing.platformLogo) await deletePlatformLogo(id);
    const result = await collection.deleteOne(platformIdFilter(id));
    if (!result.deletedCount) {
      return NextResponse.json({ success: false, message: "Platform not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error, "Failed to delete platform.");
  }
}
