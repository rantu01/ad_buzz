import { NextResponse } from "next/server";
import { getMetaCredentials } from "@/lib/advertising/credentials";
import { fetchWithTimeout } from "@/lib/httpUtil";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const creds = await getMetaCredentials();
    if (!creds.accessToken) {
      return NextResponse.json({ error: "Meta API not configured" }, { status: 500 });
    }

    const { searchParams } = new URL(request.url);
    const videoUrl = searchParams.get("url");

    if (!videoUrl) {
      return NextResponse.json({ error: "Video URL is required" }, { status: 400 });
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

    // Fetch the video with the access token
    const videoResponse = await fetchWithTimeout(videoUrl, {
      headers: {
        // Meta CDN URLs often don't need the access token in headers,
        // but some signed URLs might require it
        "User-Agent": "Mozilla/5.0 (compatible; AdsBuzz/1.0)",
      },
    });

    if (!videoResponse.ok) {
      // Try with access token in query param for signed URLs
      const urlWithToken = new URL(videoUrl);
      urlWithToken.searchParams.set("access_token", creds.accessToken);
      const retryResponse = await fetchWithTimeout(urlWithToken.toString(), {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; AdsBuzz/1.0)" },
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
    console.error("Video proxy error:", error);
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
  
  // Cache control for better performance
  headers.set("Cache-Control", "public, max-age=3600");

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