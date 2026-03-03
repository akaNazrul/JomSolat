"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import maplibregl from "maplibre-gl";
import {
  Map as MapCn,
  useMap,
  MapMarker,
  MarkerContent,
  MapControls,
  MapRoute,
  type MapRef,
} from "@/components/ui/map";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  MapPin,
  Navigation,
  Flame,
  X,
  Search,
  Crosshair,
  Plus,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { getLanternStage, distanceMeters } from "@/lib/utils";

interface MosqueData {
  osm_id: string;
  name: string;
  lat: number;
  lng: number;
  address?: string;
}

interface SelectedMosque extends MosqueData {
  visitCount?: number;
  streak?: number;
}

interface RouteResult {
  coordinates: [number, number][]; // [lng, lat] pairs from OSRM
  distance: number;                // metres
  duration: number;                // seconds
}

// ── Map style: OSM raster tiles — attribution handled by AttributionControl ──

const MAP_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    "osm-raster": {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      // No attribution here — AttributionControl below handles it to avoid duplication
    },
  },
  layers: [
    {
      id: "osm-tiles",
      type: "raster",
      source: "osm-raster",
    },
  ],
};

// ── SVG mosque marker icons as data URIs ─────────────────────────────────────

function mosqueIconSvg(fill: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">` +
    `<defs><filter id="s"><feDropShadow dx="0" dy="1" stdDeviation="1.5" flood-opacity="0.25"/></filter></defs>` +
    `<circle cx="20" cy="20" r="18" fill="${fill}" stroke="white" stroke-width="2.5" filter="url(#s)"/>` +
    `<g transform="translate(9,6)" fill="white">` +
    `<circle cx="11" cy="2.5" r="2" fill="white" opacity="0.95"/>` +
    `<circle cx="12" cy="2" r="1.6" fill="${fill}"/>` +
    `<polygon points="8.5,1.5 9,2.5 8,2.5" fill="white" opacity="0.85"/>` +
    `<path d="M4 10 Q4 4.5 11 4 Q18 4.5 18 10 Z" opacity="0.9"/>` +
    `<rect x="1" y="10" width="2.5" height="14" rx="0.7" opacity="0.85"/>` +
    `<circle cx="2.25" cy="10" r="1.5" opacity="0.8"/>` +
    `<rect x="18.5" y="10" width="2.5" height="14" rx="0.7" opacity="0.85"/>` +
    `<circle cx="19.75" cy="10" r="1.5" opacity="0.8"/>` +
    `<rect x="4" y="12" width="14" height="12" rx="0.5" opacity="0.65"/>` +
    `<path d="M9 24 V19 Q9 16 11 16 Q13 16 13 19 V24 Z" opacity="0.95"/>` +
    `<circle cx="6.5" cy="16" r="1.2" opacity="0.8"/>` +
    `<circle cx="15.5" cy="16" r="1.2" opacity="0.8"/>` +
    `</g>` +
    `</svg>`
  );
}

function mosqueIconUrl(fill: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(mosqueIconSvg(fill))}`;
}

// ── Constants ────────────────────────────────────────────────────────────────

const CHECKIN_RADIUS_M = 50;

const PRAYER_TYPE_OPTIONS = [
  { value: "fardhu", label: "Fardhu" },
  { value: "sunat", label: "Sunat" },
  { value: "tarawih", label: "Tarawih" },
  { value: "tahajjud", label: "Tahajjud" },
  { value: "other", label: "Other" },
];

const RAKAAT_OPTIONS = [
  { value: "2", label: "2 rakaat" },
  { value: "4", label: "4 rakaat" },
  { value: "8", label: "8 rakaat" },
  { value: "12", label: "12 rakaat" },
  { value: "20", label: "20 rakaat" },
];

// ── MosqueLayers — raw MapLibre layers inside mapcn Map context ──────────────

interface MosqueLayersProps {
  mosques: MosqueData[];
  visitedMosques: Record<string, number>;
  buildGeoJSON: (list: MosqueData[], visits: Record<string, number>) => GeoJSON.FeatureCollection;
  onBoundsChange: () => void;
  onMosqueSelect: (mosque: SelectedMosque) => void;
}

function MosqueLayers({
  mosques,
  visitedMosques,
  buildGeoJSON,
  onBoundsChange,
  onMosqueSelect,
}: MosqueLayersProps) {
  const { map, isLoaded } = useMap();
  const layersReady = useRef(false);
  const callbacksRef = useRef({ onBoundsChange, onMosqueSelect });
  callbacksRef.current = { onBoundsChange, onMosqueSelect };

  // Set up all mosque layers once the map is loaded
  useEffect(() => {
    if (!isLoaded || !map || layersReady.current) return;

    callbacksRef.current.onBoundsChange();

    const loadImg = (id: string, url: string) =>
      new Promise<void>((resolve) => {
        const img = new Image(40, 40);
        img.crossOrigin = "anonymous";
        img.onload = () => {
          try {
            if (map.getStyle() && !map.hasImage(id)) map.addImage(id, img);
          } catch { /* ignore */ }
          resolve();
        };
        img.onerror = () => resolve();
        img.src = url;
      });

    Promise.all([
      loadImg("mosque-visited", mosqueIconUrl("#059669")),
      loadImg("mosque-unvisited", mosqueIconUrl("#f59e0b")),
    ]).then(() => {
      map.addSource("mosques", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
        cluster: true,
        clusterMaxZoom: 15,
        clusterRadius: 50,
      });

      map.addLayer({ id: "mosque-clusters", type: "circle", source: "mosques", filter: ["has", "point_count"], paint: { "circle-color": ["step", ["get", "point_count"], "#10b981", 10, "#059669", 50, "#047857"], "circle-radius": ["step", ["get", "point_count"], 18, 10, 24, 50, 32], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5, "circle-opacity": 0.9 } });
      map.addLayer({ id: "mosque-cluster-count", type: "symbol", source: "mosques", filter: ["has", "point_count"], layout: { "text-field": "{point_count_abbreviated}", "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"], "text-size": 13 }, paint: { "text-color": "#ffffff" } });
      map.addLayer({ id: "mosque-glow", type: "circle", source: "mosques", filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "visited"], 1]], paint: { "circle-radius": ["interpolate", ["linear"], ["get", "visitCount"], 1, 18, 5, 22, 20, 30], "circle-color": "rgba(16, 185, 129, 0.3)", "circle-blur": 0.8 } });
      map.addLayer({ id: "mosque-markers", type: "symbol", source: "mosques", filter: ["!", ["has", "point_count"]], layout: { "icon-image": ["case", ["==", ["get", "visited"], 1], "mosque-visited", "mosque-unvisited"], "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.6, 14, 0.9, 18, 1.2], "icon-allow-overlap": true, "icon-anchor": "center" } });
      map.addLayer({ id: "mosque-labels", type: "symbol", source: "mosques", filter: ["!", ["has", "point_count"]], minzoom: 14, layout: { "text-field": ["get", "name"], "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"], "text-size": 11, "text-anchor": "top", "text-offset": [0, 1.2], "text-max-width": 10, "text-optional": true }, paint: { "text-color": "#1e293b", "text-halo-color": "#ffffff", "text-halo-width": 1.5 } });

      map.on("click", "mosque-clusters", async (e) => {
        const features = map.queryRenderedFeatures(e.point, { layers: ["mosque-clusters"] });
        if (!features.length) return;
        const clusterId = features[0].properties?.cluster_id;
        const src = map.getSource("mosques") as maplibregl.GeoJSONSource;
        const zoom = await src.getClusterExpansionZoom(clusterId);
        map.easeTo({ center: (features[0].geometry as GeoJSON.Point).coordinates as [number, number], zoom: zoom ?? 16 });
      });

      map.on("click", "mosque-markers", (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        const p = feat.properties;
        callbacksRef.current.onMosqueSelect({
          osm_id: p?.osm_id,
          name: p?.name || "Unknown Mosque",
          lat: Number(p?.lat),
          lng: Number(p?.lng),
          visitCount: Number(p?.visitCount) || 0,
        });
      });

      for (const layer of ["mosque-clusters", "mosque-markers"]) {
        map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
      }

      const hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 20 });
      map.on("mouseenter", "mosque-markers", (e) => {
        const feat = e.features?.[0];
        if (!feat) return;
        const coords = (feat.geometry as GeoJSON.Point).coordinates.slice() as [number, number];
        hoverPopup
          .setLngLat(coords)
          .setHTML(`<span style="font-size:12px;font-weight:500;">${feat.properties?.name || "Mosque"}</span>`)
          .addTo(map);
      });
      map.on("mouseleave", "mosque-markers", () => { hoverPopup.remove(); });

      layersReady.current = true;
    });

    const handleMoveEnd = () => callbacksRef.current.onBoundsChange();
    map.on("moveend", handleMoveEnd);
    return () => {
      map.off("moveend", handleMoveEnd);
      layersReady.current = false;
    };
  }, [isLoaded, map]);

  // Update mosque GeoJSON data whenever the list or visits change
  useEffect(() => {
    if (!map || !layersReady.current) return;
    const src = map.getSource("mosques") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData(buildGeoJSON(mosques, visitedMosques));
  }, [map, mosques, visitedMosques, buildGeoJSON]);

  return null;
}

// ── Component ────────────────────────────────────────────────────────────────

export default function MosqueMapClient() {
  const mapRef = useRef<MapRef | null>(null);

  const [selectedMosque, setSelectedMosque] = useState<SelectedMosque | null>(null);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [mapBounds, setMapBounds] = useState<{
    south: number;
    west: number;
    north: number;
    east: number;
  } | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<MosqueData[]>([]);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Check-in state
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [checkInPrayerType, setCheckInPrayerType] = useState("fardhu");
  const [checkInRakaat, setCheckInRakaat] = useState("4");
  const [checkInLoading, setCheckInLoading] = useState(false);
  const [checkInSuccess, setCheckInSuccess] = useState(false);

  // Mosque request state
  const [pinDropMode, setPinDropMode] = useState(false);
  const [pinDropCoords, setPinDropCoords] = useState<[number, number] | null>(null);
  const [requestDialogOpen, setRequestDialogOpen] = useState(false);
  const [requestName, setRequestName] = useState("");
  const [requestAddress, setRequestAddress] = useState("");
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestSuccess, setRequestSuccess] = useState(false);
  const [requestState, setRequestState] = useState("");

  // Route state
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const { user } = useAuth();
  const supabase = createClient();
  const queryClient = useQueryClient();

  // ── Get user location ────────────────────────────────────────────────────

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setUserLocation([pos.coords.latitude, pos.coords.longitude]),
        () => setUserLocation([3.139, 101.6869])
      );
    } else {
      setUserLocation([3.139, 101.6869]);
    }
  }, []);

  // ── Fetch mosques (Overture API primary, Overpass fallback) ──────────────

  const { data: mosques } = useQuery({
    queryKey: ["mosques", mapBounds],
    queryFn: async () => {
      if (!mapBounds) return [];
      const params = new URLSearchParams({
        south: String(mapBounds.south),
        west: String(mapBounds.west),
        north: String(mapBounds.north),
        east: String(mapBounds.east),
      });
      const res = await fetch(`/api/mosques?${params}`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.mosques || []) as MosqueData[];
    },
    enabled: !!mapBounds,
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev: MosqueData[] | undefined) => prev,
  });

  // ── Fetch user's visited mosques ─────────────────────────────────────────

  const { data: visitedMosques } = useQuery({
    queryKey: ["visited-mosques"],
    queryFn: async () => {
      if (!user) return {};
      const { data } = await supabase
        .from("prayer_logs")
        .select("mosque_id, mosques(osm_id)")
        .eq("user_id", user.id)
        .not("mosque_id", "is", null);

      const visits: Record<string, number> = {};
      (
        (data || []) as unknown as Array<{
          mosque_id: string;
          mosques: { osm_id: string | null } | null;
        }>
      ).forEach((log) => {
        const osmId = log.mosques?.osm_id;
        if (osmId) visits[osmId] = (visits[osmId] || 0) + 1;
      });
      return visits;
    },
    enabled: !!user,
  });

  // ── Helpers ──────────────────────────────────────────────────────────────

  const handleBoundsChange = useCallback(() => {
    if (!mapRef.current) return;
    const b = mapRef.current.getBounds();
    setMapBounds({
      south: b.getSouth(),
      west: b.getWest(),
      north: b.getNorth(),
      east: b.getEast(),
    });
  }, []);

  const buildGeoJSON = useCallback(
    (list: MosqueData[], visits: Record<string, number> = {}): GeoJSON.FeatureCollection => ({
      type: "FeatureCollection",
      features: list.map((m) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [m.lng, m.lat] },
        properties: {
          osm_id: m.osm_id,
          name: m.name,
          lat: m.lat,
          lng: m.lng,
          visited: (visits[m.osm_id] || 0) > 0 ? 1 : 0,
          visitCount: visits[m.osm_id] || 0,
        },
      })),
    }),
    []
  );

  // ── Search handler ───────────────────────────────────────────────────────

  const handleSearchChange = useCallback(
    (query: string) => {
      setSearchQuery(query);
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
      if (!query.trim()) {
        setSearchResults([]);
        setShowSearchResults(false);
        return;
      }
      searchTimeoutRef.current = setTimeout(() => {
        const q = query.toLowerCase();
        const results = (mosques || []).filter((m) => m.name.toLowerCase().includes(q)).slice(0, 8);
        setSearchResults(results);
        setShowSearchResults(true);
        if (results.length < 3) {
          fetch(`/api/mosques?search=${encodeURIComponent(query)}`)
            .then((r) => r.json())
            .then((data) => {
              const serverResults = (data.mosques || []) as MosqueData[];
              const seen = new Set(results.map((r) => r.osm_id));
              const merged = [
                ...results,
                ...serverResults.filter((m) => !seen.has(m.osm_id)),
              ].slice(0, 8);
              setSearchResults(merged);
            })
            .catch(() => {});
        }
      }, 300);
    },
    [mosques]
  );

  const handleSearchSelect = useCallback(
    (mosque: MosqueData) => {
      setShowSearchResults(false);
      setSearchQuery(mosque.name);
      setSelectedMosque({ ...mosque, visitCount: visitedMosques?.[mosque.osm_id] || 0 });
      if (mapRef.current) {
        mapRef.current.flyTo({ center: [mosque.lng, mosque.lat], zoom: 16, duration: 1000 });
      }
    },
    [visitedMosques]
  );

  // ── Check-in handler ─────────────────────────────────────────────────────

  const mosqueDistance =
    selectedMosque && userLocation
      ? distanceMeters(userLocation[0], userLocation[1], selectedMosque.lat, selectedMosque.lng)
      : Infinity;

  const canCheckIn = mosqueDistance <= CHECKIN_RADIUS_M;

  const handleCheckIn = async () => {
    if (!selectedMosque || !user || !userLocation || !canCheckIn) return;
    setCheckInLoading(true);
    setCheckInSuccess(false);
    try {
      const res = await fetch("/api/mosques/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mosque_osm_id: selectedMosque.osm_id,
          mosque_name: selectedMosque.name,
          mosque_lat: selectedMosque.lat,
          mosque_lng: selectedMosque.lng,
          user_lat: userLocation[0],
          user_lng: userLocation[1],
          prayer_type: checkInPrayerType,
          rakaat: Number(checkInRakaat),
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Check-in failed");
      }
      setCheckInSuccess(true);
      setCheckInOpen(false);
      queryClient.invalidateQueries({ queryKey: ["visited-mosques"] });
      setSelectedMosque((prev) =>
        prev ? { ...prev, visitCount: (prev.visitCount || 0) + 1 } : null
      );
      setTimeout(() => setCheckInSuccess(false), 3000);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Check-in failed");
    } finally {
      setCheckInLoading(false);
    }
  };

  // ── Pin drop mode handlers ───────────────────────────────────────────────

  const enterPinDropMode = () => {
    setPinDropMode(true);
    setSelectedMosque(null);
    setCheckInOpen(false);
  };

  const exitPinDropMode = () => {
    setPinDropMode(false);
    setPinDropCoords(null);
  };

  const confirmPinDrop = () => {
    if (!mapRef.current) return;
    const center = mapRef.current.getCenter();
    setPinDropCoords([center.lat, center.lng]);
    setPinDropMode(false);
    setRequestDialogOpen(true);
  };

  const submitMosqueRequest = async () => {
    if (!requestName.trim() || !pinDropCoords || !user) return;
    setRequestLoading(true);
    try {
      const res = await fetch("/api/mosques/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: requestName.trim(),
          lat: pinDropCoords[0],
          lng: pinDropCoords[1],
          address: requestAddress.trim() || null,
          state: requestState.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Request failed");
      }
      setRequestSuccess(true);
      setRequestDialogOpen(false);
      setRequestName("");
      setRequestAddress("");
      setRequestState("");
      setPinDropCoords(null);
      setTimeout(() => setRequestSuccess(false), 4000);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Request failed");
    } finally {
      setRequestLoading(false);
    }
  };

  // ── Fetch driving route (OSRM) ───────────────────────────────────────────

  const fetchRoute = useCallback(async () => {
    if (!userLocation || !selectedMosque) return;
    setRouteLoading(true);
    setRouteError(null);
    setRouteResult(null);
    try {
      const [userLat, userLng] = userLocation;
      const url =
        `https://router.project-osrm.org/route/v1/driving/` +
        `${userLng},${userLat};${selectedMosque.lng},${selectedMosque.lat}` +
        `?overview=full&geometries=geojson`;
      const res = await fetch(url);
      const data = await res.json() as {
        code: string;
        routes: Array<{
          distance: number;
          duration: number;
          geometry: { type: "LineString"; coordinates: [number, number][] };
        }>;
      };
      if (data.code !== "Ok" || !data.routes.length)
        throw new Error("No route found to this mosque");
      const r = data.routes[0];
      const result: RouteResult = {
        coordinates: r.geometry.coordinates,
        distance: r.distance,
        duration: r.duration,
      };
      setRouteResult(result);
      // Fit map to show full route with padding
      if (mapRef.current) {
        const bounds = result.coordinates.reduce(
          (b, [lng, lat]) => b.extend([lng, lat] as [number, number]),
          new maplibregl.LngLatBounds(
            [selectedMosque.lng, selectedMosque.lat],
            [userLng, userLat]
          )
        );
        mapRef.current.fitBounds(bounds, { padding: 80, duration: 800 });
      }
    } catch (err) {
      setRouteError(err instanceof Error ? err.message : "Route unavailable");
    } finally {
      setRouteLoading(false);
    }
  }, [userLocation, selectedMosque]);

  // Clear route when a different mosque is selected
  useEffect(() => {
    setRouteResult(null);
    setRouteError(null);
  }, [selectedMosque?.osm_id]);

  // ── Center on user ───────────────────────────────────────────────────────

  const centerOnUser = () => {
    if (mapRef.current && userLocation) {
      mapRef.current.flyTo({ center: [userLocation[1], userLocation[0]], zoom: 14, duration: 1000 });
    }
  };

  // ── Loading state ────────────────────────────────────────────────────────

  if (!userLocation) {
    return (
      <div className="flex flex-col items-center justify-center h-[calc(100vh-8rem)] gap-4">
        <Skeleton className="w-full h-full rounded-lg" />
        <p className="text-sm text-gray-500 dark:text-gray-400">Getting your location...</p>
      </div>
    );
  }

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="relative h-[calc(100vh-8rem)] md:h-[calc(100vh-4rem)]">
      {/* Map — mapcn declarative wrapper */}
      <MapCn
        ref={mapRef}
        center={[userLocation[1], userLocation[0]]}
        zoom={14}
        styles={{ light: MAP_STYLE, dark: MAP_STYLE }}
        attributionControl={{
          customAttribution:
            '\u00a9 <a href="https://openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a>, <a href="https://overturemaps.org" target="_blank">Overture Maps Foundation</a>',
          compact: true,
        }}
        className="w-full h-full rounded-lg overflow-hidden"
      >
        {/* Mosque layers — raw MapLibre (custom SVG icons + visit-glow) */}
        <MosqueLayers
          mosques={mosques || []}
          visitedMosques={visitedMosques || {}}
          buildGeoJSON={buildGeoJSON}
          onBoundsChange={handleBoundsChange}
          onMosqueSelect={(m) => { setSelectedMosque(m); setCheckInOpen(false); }}
        />
        {/* User location dot */}
        <MapMarker longitude={userLocation[1]} latitude={userLocation[0]}>
          <MarkerContent>
            <div style={{ width: 20, height: 20, background: "#3b82f6", border: "3px solid white", borderRadius: "50%", boxShadow: "0 0 10px rgba(59,130,246,0.6)" }} />
          </MarkerContent>
        </MapMarker>
        {/* Zoom controls */}
        <MapControls showZoom position="bottom-right" />
        {/* Driving route line — declarative */}
        {routeResult && (
          <MapRoute
            coordinates={routeResult.coordinates}
            color="#3b82f6"
            width={5}
            opacity={0.85}
          />
        )}
      </MapCn>

      {/* ── Search bar ── */}
      <div className="absolute top-3 left-3 right-14 z-[15]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
          <Input
            type="text"
            placeholder="Search mosque or surau…"
            className="pl-9 pr-3 bg-white/95 dark:bg-gray-900/95 backdrop-blur-sm shadow-lg border-gray-200 dark:border-gray-700"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            onFocus={() => { if (searchResults.length > 0) setShowSearchResults(true); }}
            onBlur={() => { setTimeout(() => setShowSearchResults(false), 200); }}
          />
          {showSearchResults && searchResults.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-gray-900 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 max-h-64 overflow-y-auto">
              {searchResults.map((m) => (
                <button
                  key={m.osm_id}
                  className="w-full text-left px-3 py-2.5 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 last:border-0 transition-colors"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSearchSelect(m)}
                >
                  <MapPin className="h-4 w-4 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-sm block truncate">{m.name}</span>
                    {m.address && <span className="text-xs text-gray-400 dark:text-gray-500 block truncate">{m.address}</span>}
                  </div>
                </button>
              ))}
            </div>
          )}
          {showSearchResults && searchQuery.trim() && searchResults.length === 0 && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-gray-900 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 p-3">
              <p className="text-sm text-gray-500 dark:text-gray-400 text-center">No mosques found</p>
            </div>
          )}
        </div>
      </div>

      {/* Center-on-user button */}
      <div className="absolute top-3 right-3 z-[15]">
        <Button size="icon" variant="outline" className="bg-white dark:bg-gray-900 shadow-lg" onClick={centerOnUser} title="Center on my location">
          <Navigation className="h-4 w-4" />
        </Button>
      </div>

      {/* ── Pin drop mode overlay ── */}
      {pinDropMode && (
        <>
          <div className="absolute inset-0 z-[12] pointer-events-none flex items-center justify-center">
            <Crosshair className="h-10 w-10 text-red-500 drop-shadow-lg" />
          </div>
          <div className="absolute top-16 left-4 right-4 z-[15] flex justify-center">
            <div className="bg-black/70 text-white text-sm px-4 py-2 rounded-full">
              Pan the map to position the crosshair on the mosque location
            </div>
          </div>
          <div className="absolute bottom-20 left-4 right-4 z-[15] flex justify-center gap-3">
            <Button variant="outline" className="bg-white dark:bg-gray-900 shadow-lg" onClick={exitPinDropMode}>
              <X className="h-4 w-4 mr-1" /> Cancel
            </Button>
            <Button className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg" onClick={confirmPinDrop}>
              <MapPin className="h-4 w-4 mr-1" /> Confirm Location
            </Button>
          </div>
        </>
      )}

      {/* ── Mosque info panel with check-in ── */}
      {selectedMosque && !pinDropMode && (
        <div className="absolute bottom-4 left-4 right-4 z-[10] md:left-auto md:right-4 md:bottom-4 md:w-80">
          <Card className="shadow-xl">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-emerald-600" />
                  <CardTitle className="text-base">{selectedMosque.name}</CardTitle>
                </div>
                <button onClick={() => { setSelectedMosque(null); setCheckInOpen(false); setRouteResult(null); setRouteError(null); }} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                {selectedMosque.visitCount && selectedMosque.visitCount > 0 ? (
                  <>
                    <Badge variant="default">
                      {selectedMosque.visitCount} visit{selectedMosque.visitCount !== 1 ? "s" : ""}
                    </Badge>
                    {selectedMosque.streak && (
                      <Badge variant="gold">
                        <Flame className="h-3 w-3 mr-1" />
                        {selectedMosque.streak} day streak
                      </Badge>
                    )}
                  </>
                ) : (
                  <Badge variant="outline">Not visited yet</Badge>
                )}
              </div>

              {selectedMosque.visitCount && selectedMosque.visitCount > 0 && (
                <div className="text-sm text-gray-500 dark:text-gray-400">
                  {getLanternStage(selectedMosque.streak || 0).name} &middot;{" "}
                  {getLanternStage(selectedMosque.streak || 0).description}
                </div>
              )}

              <div className="text-xs text-gray-400 dark:text-gray-500">
                {selectedMosque.lat.toFixed(4)}, {selectedMosque.lng.toFixed(4)}
                {mosqueDistance !== Infinity && (
                  <span className="ml-2">
                    ({mosqueDistance < 1000
                      ? `${Math.round(mosqueDistance)}m away`
                      : `${(mosqueDistance / 1000).toFixed(1)}km away`})
                  </span>
                )}
              </div>

              {user && !checkInOpen && !checkInSuccess && (
                <Button
                  className={canCheckIn ? "w-full bg-emerald-600 hover:bg-emerald-700 text-white" : "w-full"}
                  variant={canCheckIn ? "default" : "outline"}
                  disabled={!canCheckIn}
                  onClick={() => setCheckInOpen(true)}
                >
                  <CheckCircle2 className="h-4 w-4 mr-2" />
                  {canCheckIn ? "Check In" : `Move closer to check in (${CHECKIN_RADIUS_M}m)`}
                </Button>
              )}

              {checkInSuccess && (
                <div className="text-center text-sm text-emerald-600 font-medium py-2">
                  ✓ Checked in successfully!
                </div>
              )}

              {checkInOpen && (
                <div className="space-y-2 pt-1 border-t border-gray-100 dark:border-gray-700">
                  <p className="text-xs font-medium text-gray-600 dark:text-gray-400">Quick Check-In</p>
                  <Select options={PRAYER_TYPE_OPTIONS} value={checkInPrayerType} onChange={(e) => setCheckInPrayerType(e.target.value)} />
                  <Select options={RAKAAT_OPTIONS} value={checkInRakaat} onChange={(e) => setCheckInRakaat(e.target.value)} />
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1" onClick={() => setCheckInOpen(false)}>Cancel</Button>
                    <Button size="sm" className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white" disabled={checkInLoading} onClick={handleCheckIn}>
                      {checkInLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm"}
                    </Button>
                  </div>
                </div>
              )}

              {/* ── Get Directions ── */}
              {!checkInOpen && (
                <div className="pt-1 border-t border-gray-100 dark:border-gray-700 space-y-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    disabled={routeLoading}
                    onClick={routeResult ? () => { setRouteResult(null); } : fetchRoute}
                  >
                    {routeLoading ? (
                      <><Loader2 className="h-3 w-3 mr-1.5 animate-spin" />Finding route…</>
                    ) : routeResult ? (
                      <><X className="h-3 w-3 mr-1.5" />Clear Route</>
                    ) : (
                      <><Navigation className="h-3 w-3 mr-1.5" />Get Directions</>
                    )}
                  </Button>

                  {routeResult && (
                    <div className="rounded-md bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 px-3 py-2 text-xs text-blue-700 dark:text-blue-300 flex items-center justify-between">
                      <span className="font-medium">
                        {routeResult.distance < 1000
                          ? `${Math.round(routeResult.distance)} m`
                          : `${(routeResult.distance / 1000).toFixed(1)} km`}
                      </span>
                      <span className="text-blue-500">•</span>
                      <span>~{Math.ceil(routeResult.duration / 60)} min drive</span>
                    </div>
                  )}

                  {routeError && (
                    <p className="text-xs text-red-500 text-center">{routeError}</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ── Top-left below search: Legend + Missing mosque prompt ── */}
      {!pinDropMode && (
        <div className="absolute top-14 left-3 z-[14] flex flex-col gap-2">
          <Card className="bg-white/95 dark:bg-gray-900/95 backdrop-blur-sm shadow-lg">
            <CardContent className="p-3 space-y-1.5">
              <div className="flex items-center gap-2 text-xs">
                <div className="w-3 h-3 rounded-full bg-emerald-600 ring-2 ring-emerald-300" />
                <span>Visited mosque</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <div className="w-3 h-3 rounded-full bg-amber-400" />
                <span>Not visited</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <div className="w-3 h-3 rounded-full bg-blue-500 ring-2 ring-blue-200" />
                <span>Your location</span>
              </div>
            </CardContent>
          </Card>
          <button
            className="text-xs text-gray-500 dark:text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400 underline underline-offset-2 flex items-center gap-1 transition-colors px-1"
            onClick={() => {
              if (!user) { alert("Please log in to submit a mosque request."); return; }
              enterPinDropMode();
            }}
          >
            <Plus className="h-3 w-3" />
            Missing mosque? Click here
          </button>
        </div>
      )}

      {/* ── Request success toast ── */}
      {requestSuccess && (
        <div className="absolute top-16 left-4 right-4 z-[20] flex justify-center">
          <div className="bg-emerald-600 text-white text-sm px-4 py-2.5 rounded-lg shadow-lg flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            Request submitted! An admin will review it.
          </div>
        </div>
      )}

      {/* ── Mosque request dialog ── */}
      <Dialog open={requestDialogOpen} onOpenChange={setRequestDialogOpen}>
        <DialogHeader>
          <DialogTitle>Request New Mosque</DialogTitle>
          <DialogDescription>
            Submit a request to add a mosque or surau that is missing from the map. An admin will review and approve it.
          </DialogDescription>
        </DialogHeader>
        <DialogContent className="space-y-3">
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Mosque / Surau Name <span className="text-red-500">*</span>
            </label>
            <Input placeholder="e.g. Surau Al-Iman" value={requestName} onChange={(e) => setRequestName(e.target.value)} className="mt-1" />
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Address <span className="text-red-500">*</span>
            </label>
            <Input placeholder="e.g. Level 2, Plaza XYZ, Jalan ABC" value={requestAddress} onChange={(e) => setRequestAddress(e.target.value)} className="mt-1" />
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              State <span className="text-red-500">*</span>
            </label>
            <Select
              options={[
                { value: "", label: "Select state…" },
                { value: "Johor", label: "Johor" },
                { value: "Kedah", label: "Kedah" },
                { value: "Kelantan", label: "Kelantan" },
                { value: "Melaka", label: "Melaka" },
                { value: "Negeri Sembilan", label: "Negeri Sembilan" },
                { value: "Pahang", label: "Pahang" },
                { value: "Perak", label: "Perak" },
                { value: "Perlis", label: "Perlis" },
                { value: "Pulau Pinang", label: "Pulau Pinang" },
                { value: "Sabah", label: "Sabah" },
                { value: "Sarawak", label: "Sarawak" },
                { value: "Selangor", label: "Selangor" },
                { value: "Terengganu", label: "Terengganu" },
                { value: "WP Kuala Lumpur", label: "WP Kuala Lumpur" },
                { value: "WP Labuan", label: "WP Labuan" },
                { value: "WP Putrajaya", label: "WP Putrajaya" },
              ]}
              value={requestState}
              onChange={(e) => setRequestState(e.target.value)}
              className="mt-1"
            />
          </div>
          {pinDropCoords && (
            <p className="text-xs text-gray-400">📍 {pinDropCoords[0].toFixed(5)}, {pinDropCoords[1].toFixed(5)}</p>
          )}
        </DialogContent>
        <DialogFooter>
          <Button variant="outline" onClick={() => { setRequestDialogOpen(false); setPinDropCoords(null); }}>Cancel</Button>
          <Button
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
            disabled={!requestName.trim() || !requestAddress.trim() || !requestState || requestLoading}
            onClick={submitMosqueRequest}
          >
            {requestLoading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
            Submit Request
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
