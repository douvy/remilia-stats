import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url");

  if (!url) {
    return NextResponse.json({ error: "Missing url parameter" }, { status: 400 });
  }

  // Only allow proxying from remilia.net domains
  const allowedDomains = [
    "https://remilia.net/",
    "https://www.remilia.net/",
    "https://static.remilia.net/",
    "https://pfp.remilia.net/"
  ];

  if (!allowedDomains.some(domain => url.startsWith(domain))) {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }

  try {
    // Same identifying headers as the rest of the app's upstream requests
    const response = await fetch(url, {
      headers: { "Accept": "image/*", "User-Agent": "RemiliaStats/2.0" },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      console.error(`Failed to fetch image: ${response.status} ${response.statusText}`);
      return NextResponse.json({ error: "Failed to fetch image" }, { status: response.status });
    }

    // Images only: anything else from upstream would be served from our origin
    const contentType = response.headers.get("Content-Type") || "";
    if (!contentType.startsWith("image/")) {
      return NextResponse.json({ error: "Not an image" }, { status: 415 });
    }

    const arrayBuffer = await response.arrayBuffer();

    return new NextResponse(arrayBuffer, {
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error("Proxy image error:", error);
    return NextResponse.json({ error: "Failed to fetch image" }, { status: 500 });
  }
}
