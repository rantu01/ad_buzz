import { NextResponse } from "next/server";
import { getMetaCredentials } from "@/lib/advertising/credentials";
import { requireAdmin } from "@/lib/apiAuth";
import { verifyVideoProxySig } from "@/lib/videoProxyAuth";
import { fetchWithTimeout } from "@/lib/httpUtil";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const videoUrl = searchParams.get("url");
    const exp = searchParams.get("exp");
    const sig = searchParams.get("sig");

    if (!videoUrl) {
      return NextResponse.json({ error: "Video URL is required" }, { status: 400 });
    }

    const signedValid = verifyVideoProxySig(videoUrl, exp, sig, { scope: "admin" });
    if (!signedValid) {
      const auth = await requireAdmin(
        request,
        ["advertising_campaigns_read", "advertising_performance_read"],
        "view advertising videos"
      );
      if (!auth.ok) {
        return NextResponse.json({ error: auth.message || "Unauthorized" }, { status: auth.status || 401 });
      }
    }

    const creds = await getMetaCredentials();
    if (!creds.accessToken) {
      return NextResponse.json({ error: "Meta API not configured" }, { status: 500 });
    }

    // Validate the URL is from Meta's CDN
    try {
      const url = new URL(videoUrl);
      const hostname = url.hostname.toLowerCase();
      if (
        !hostname.includes("facebook") &&
        !hostname.includes("fbcdn") &&
        !hostname.includes("cdninstagram") &&
        !hostname.includes("instagram")
      ) {
        return NextResponse.json({ error: "Invalid video source" }, { status: 400 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid URL format" }, { status: 400 });
    }

    const upstreamHeaders = {
      "User-Agent": "Mozilla/5.0 (compatible; AdsBuzz/1.0)",
    };
    const rangeHeader = request.headers.get("range");
    if (rangeHeader) upstreamHeaders.Range = rangeHeader;

    const videoResponse = await fetchWithTimeout(videoUrl, {
      headers: upstreamHeaders,
    });

    if (!videoResponse.ok) {
      // Retry with Bearer header instead of putting the access token in URL query params.
      const retryResponse = await fetchWithTimeout(videoUrl, {
        headers: {
          ...upstreamHeaders,
          Authorization: `Bearer ${creds.accessToken}`,
        },
      });

      if (!retryResponse.ok) {
        return NextResponse.json(
          { error: `Failed to fetch video: ${retryResponse.status}` },
          { status: retryResponse.status }
        );
      }

      return streamVideoResponse(retryResponse);
    }

    return streamVideoResponse(videoResponse);
  } catch (error) {
    console.error("Admin video proxy error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

function streamVideoResponse(response) {
  const headers = new Headers();
  
  // Copy relevant headers for video streaming
  const contentType = response.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);
  
  const contentLength = response.headers.get("content-length");
  if (contentLength) headers.set("Content-Length", contentLength);
  
  const acceptRanges = response.headers.get("accept-ranges");
  if (acceptRanges) headers.set("Accept-Ranges", acceptRanges);
  
  const contentRange = response.headers.get("content-range");
  if (contentRange) headers.set("Content-Range", contentRange);
  
  // Enable CORS for video playback
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Range, Content-Range, Content-Type");
  headers.set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
  
  // Private cache control so authenticated media is not stored in shared proxies
  headers.set("Cache-Control", "private, max-age=3600");

  return new NextResponse(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Range, Content-Range, Content-Type",
      "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
    },
  });
}

export async function HEAD(request) {
  // Handle HEAD requests for video metadata
  return GET(request);
}