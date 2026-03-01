import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const south = searchParams.get("south");
    const west = searchParams.get("west");
    const north = searchParams.get("north");
    const east = searchParams.get("east");

    if (!south || !west || !north || !east) {
      return NextResponse.json(
        { error: "Bounding box parameters required (south, west, north, east)" },
        { status: 400 }
      );
    }

    const bbox = `${south},${west},${north},${east}`;
    const query = `[out:json][timeout:25];(node["amenity"="place_of_worship"]["religion"="muslim"](${bbox});way["amenity"="place_of_worship"]["religion"="muslim"](${bbox}););out center;`;

    const response = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
    });

    if (!response.ok) {
      throw new Error(`Overpass API returned ${response.status}`);
    }

    const data = await response.json();

    const mosques = data.elements
      .filter((el: Record<string, unknown>) => {
        const center = el.center as { lat: number; lon: number } | undefined;
        return el.lat || center?.lat;
      })
      .map((el: Record<string, unknown>) => {
        const tags = (el.tags || {}) as Record<string, string>;
        const center = el.center as { lat: number; lon: number } | undefined;
        return {
          osm_id: String(el.id),
          name: tags.name || tags["name:en"] || tags["name:ms"] || "Mosque",
          lat: (el.lat as number) || center?.lat || 0,
          lng: (el.lon as number) || center?.lon || 0,
        };
      });

    return NextResponse.json(
      { mosques },
      {
        headers: {
          "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=43200",
        },
      }
    );
  } catch (error) {
    console.error("Mosque fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch mosque data", mosques: [] },
      { status: 500 }
    );
  }
}
