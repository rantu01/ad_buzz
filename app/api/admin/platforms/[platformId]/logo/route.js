import { NextResponse } from "next/server";
import { getPlatformsCollection, getPlatformLogo } from "@/lib/platformModel";

// Serves a platform's stored logo image. Platform logos are public brand
// assets, so no session is required to view them; only the upload/replace
// and delete paths are admin-protected.
export async function GET(request, { params }) {
  try {
    const { platformId } = await params;
    const key = String(platformId || "").trim();
    if (!key) {
      return NextResponse.json({ success: false, message: "A platform ID is required." }, { status: 400 });
    }

    const collection = await getPlatformsCollection();
    const platform = await collection.findOne({ platformId: key });
    if (!platform) {
      return NextResponse.json({ success: false, message: "Platform not found." }, { status: 404 });
    }

    const doc = await getPlatformLogo(key);
    if (!doc) {
      return NextResponse.json({ success: false, message: "No logo found for this platform." }, { status: 404 });
    }

    const data = Buffer.from(doc.data.buffer || doc.data);
    return new Response(data, {
      status: 200,
      headers: {
        "Content-Type": doc.type || "image/png",
        "Content-Disposition": `inline; filename="${encodeURIComponent(doc.name)}"`,
        "Content-Length": String(data.length),
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message || "Failed to load logo." }, { status: 500 });
  }
}
