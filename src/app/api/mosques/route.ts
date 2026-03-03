import { NextRequest, NextResponse } from "next/server";

// Overture Maps place categories that represent mosques/surau
const MOSQUE_CATEGORIES = ["mosque", "place_of_worship"];

interface OvertureFeature {
  type: "Feature";
  geometry: {
    type: string;
    coordinates: [number, number]; // [lng, lat]
  };
  properties: {
    id: string;
    names?: {
      primary?: string;
      common?: Record<string, string>;
    };
    categories?: {
      main?: string;
      alternate?: string[];
    };
    [key: string]: unknown;
  };
}

interface OvertureResponse {
  type: "FeatureCollection";
  features: OvertureFeature[];
}

/**
 * Fetch mosque/surau data from Overture Maps API.
 * Overture merges OSM + Meta + Microsoft + Esri for better POI coverage,
 * especially for surau/musolla in Malaysia/SEA that may be missing from OSM alone.
 */
async function fetchOvertureMapsMosques(
  south: string,
  west: string,
  north: string,
  east: string
): Promise<{ osm_id: string; name: string; lat: number; lng: number }[]> {
  // Overture Maps API uses bbox format: west,south,east,north (minX,minY,maxX,maxY)
  const bbox = `${west},${south},${east},${north}`;

  const url = new URL("https://api.overturemaps.org/v0/vt/places");
  url.searchParams.set("bbox", bbox);
  url.searchParams.set("f", "geojson");

  const response = await fetch(url.toString(), {
    headers: { Accept: "application/geo+json" },
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    throw new Error(`Overture Maps API returned ${response.status}`);
  }

  const data = (await response.json()) as OvertureResponse;

  return (data.features || [])
    .filter((feature) => {
      const mainCat = feature.properties.categories?.main?.toLowerCase() || "";
      const altCats = (feature.properties.categories?.alternate || []).map((c) =>
        c.toLowerCase()
      );
      const allCats = [mainCat, ...altCats];

      // Match mosque-related categories
      return allCats.some(
        (cat) =>
          MOSQUE_CATEGORIES.includes(cat) ||
          cat.includes("mosque") ||
          cat.includes("masjid") ||
          cat.includes("surau") ||
          cat.includes("musolla") ||
          cat.includes("musholla")
      );
    })
    .filter((feature) => {
      const coords = feature.geometry?.coordinates;
      return coords && coords.length >= 2;
    })
    .map((feature) => {
      const [lng, lat] = feature.geometry.coordinates;
      const names = feature.properties.names;
      const name =
        names?.primary ||
        names?.common?.ms ||
        names?.common?.en ||
        names?.common?.ar ||
        "Masjid";

      return {
        osm_id: feature.properties.id, // Overture GERS ID for stable referencing
        name,
        lat,
        lng,
      };
    });
}

/**
 * Fetch mosques from Overpass API with retry logic for transient failures (504, 429).
 */
async function fetchOverpassMosques(
  south: string,
  west: string,
  north: string,
  east: string,
  retryCount = 0
): Promise<{ osm_id: string; name: string; lat: number; lng: number }[]> {
  const bbox = `${south},${west},${north},${east}`;
  const query = `[out:json][timeout:30];(
    node["amenity"="place_of_worship"]["religion"="muslim"](${bbox});
    way["amenity"="place_of_worship"]["religion"="muslim"](${bbox});
    relation["amenity"="place_of_worship"]["religion"="muslim"](${bbox});
    node["building"="mosque"](${bbox});
    way["building"="mosque"](${bbox});
    relation["building"="mosque"](${bbox});
    node["amenity"="mosque"](${bbox});
    way["amenity"="mosque"](${bbox});
    relation["amenity"="mosque"](${bbox});
  );out center;`;

  try {
    const response = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(30000),
    });

    // Retry on transient errors (504, 429) with exponential backoff
    if ((response.status === 504 || response.status === 429) && retryCount < 2) {
      const delay = Math.pow(2, retryCount) * 1000; // 1s, 2s
      await new Promise((resolve) => setTimeout(resolve, delay));
      return fetchOverpassMosques(south, west, north, east, retryCount + 1);
    }

    if (!response.ok) {
      throw new Error(`Overpass API returned ${response.status}`);
    }

    const data = await response.json();
    return (data.elements || [])
    .filter((el: Record<string, unknown>) => {
      const center = el.center as { lat: number; lon: number } | undefined;
      return el.lat || center?.lat;
    })
    .map((el: Record<string, unknown>) => {
      const tags = (el.tags || {}) as Record<string, string>;
      const center = el.center as { lat: number; lon: number } | undefined;
      return {
        osm_id: `${el.type}_${el.id}`,
        name: tags.name || tags["name:ms"] || tags["name:en"] || tags["name:ar"] || "Masjid",
        lat: (el.lat as number) || center?.lat || 0,
        lng: (el.lon as number) || center?.lon || 0,
      };
    });
  } catch (error) {
    console.error("Overpass fetch error:", error);
    throw error; // Re-throw to let caller handle retry logic
  }
}

/**
 * Fallback text search using Nominatim geocoding (free, no API key).
 * Used when the frontend search bar can't find results in the current viewport.
 */
async function searchNominatimMosques(
  query: string
): Promise<{ osm_id: string; name: string; lat: number; lng: number; address?: string }[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", `${query} mosque`);
  url.searchParams.set("format", "json");
  url.searchParams.set("countrycodes", "my");
  url.searchParams.set("limit", "8");
  url.searchParams.set("addressdetails", "1");

  const response = await fetch(url.toString(), {
    headers: {
      "User-Agent": "JomSolat/1.0",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) return [];

  const data = (await response.json()) as Array<{
    osm_id: number;
    osm_type: string;
    display_name: string;
    lat: string;
    lon: string;
    address?: {
      suburb?: string;
      village?: string;
      town?: string;
      city?: string;
      county?: string;
      state?: string;
      postcode?: string;
    };
  }>;

  return data.map((item) => {
    const addr = item.address;
    const parts: string[] = [];
    const locality = addr?.suburb || addr?.village || addr?.town || addr?.city || addr?.county;
    if (locality) parts.push(locality);
    if (addr?.state) parts.push(addr.state);
    if (addr?.postcode) parts.push(addr.postcode);
    return {
      osm_id: `${item.osm_type}_${item.osm_id}`,
      name: item.display_name.split(",")[0] || "Masjid",
      lat: parseFloat(item.lat),
      lng: parseFloat(item.lon),
      address: parts.length > 0 ? parts.join(", ") : undefined,
    };
  });
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    // ── Text search mode ───────────────────────────────────────────────
    const search = searchParams.get("search");
    if (search && search.trim()) {
      try {
        const results = await searchNominatimMosques(search.trim());
        return NextResponse.json(
          { mosques: results },
          {
            headers: {
              "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=1800",
            },
          }
        );
      } catch (searchError) {
        console.error("Nominatim search error:", searchError);
        return NextResponse.json({ mosques: [] });
      }
    }

    // ── Bounding box mode ──────────────────────────────────────────────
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

    let mosques: { osm_id: string; name: string; lat: number; lng: number }[];

    // Primary: Overture Maps (better coverage for MY mosques/surau)
    // Fallback: Overpass API (OSM) if Overture is unavailable
    try {
      mosques = await fetchOvertureMapsMosques(south, west, north, east);
    } catch (overtureError) {
      console.warn("Overture Maps API failed, falling back to Overpass:", overtureError);
      try {
        mosques = await fetchOverpassMosques(south, west, north, east);
      } catch (overpassError) {
        console.warn("Overpass API also failed, returning empty results:", overpassError);
        // Return empty array instead of failing - external APIs are unreliable
        mosques = [];
      }
    }

    // Deduplicate by proximity (within ~111m grid) to avoid duplicate markers
    const seen = new Map<string, boolean>();
    const uniqueMosques = mosques.filter((m) => {
      const key = `${m.lat.toFixed(3)}_${m.lng.toFixed(3)}_${m.name}`;
      if (seen.has(key)) return false;
      seen.set(key, true);
      return true;
    });

    return NextResponse.json(
      { mosques: uniqueMosques },
      {
        headers: {
          "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=43200",
        },
      }
    );
  } catch (error) {
    console.error("Mosque fetch error:", error);
    // Return 200 with empty array on unexpected errors - graceful fallback
    return NextResponse.json(
      { mosques: [], error: "Unable to fetch mosque data at this time" },
      { status: 200 }
    );
  }
}
