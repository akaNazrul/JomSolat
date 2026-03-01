"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import "leaflet.markercluster";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MapPin, Navigation, Flame, X } from "lucide-react";
import { getLanternStage } from "@/lib/utils";

interface MosqueData {
  osm_id: string;
  name: string;
  lat: number;
  lng: number;
}

interface SelectedMosque extends MosqueData {
  visitCount?: number;
  streak?: number;
}

// Create mosque marker SVG
function createMosqueIcon(visited: boolean, visitCount: number = 0): L.DivIcon {
  const glowOpacity = Math.min(0.3 + visitCount * 0.1, 1);
  const color = visited ? "#059669" : "#9ca3af";
  const glowStyle = visited
    ? `filter: drop-shadow(0 0 ${glowOpacity * 12}px rgba(16, 185, 129, ${glowOpacity}));`
    : "";

  return L.divIcon({
    className: "mosque-marker",
    html: `
      <div style="position:relative; width:32px; height:32px; ${glowStyle}">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="${color}" xmlns="http://www.w3.org/2000/svg">
          <path d="M12 2C11.5 2 11 2.19 10.59 2.59L7 6.17V4H5V8.17L2.59 10.59C2.22 10.95 2 11.45 2 12V20C2 21.1 2.9 22 4 22H20C21.1 22 22 21.1 22 20V12C22 11.45 21.78 10.95 21.41 10.59L12 2ZM12 4.83L19.17 12H4.83L12 4.83ZM4 14H20V20H4V14Z"/>
          <circle cx="12" cy="17" r="2" fill="white" opacity="0.8"/>
        </svg>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -32],
  });
}

export default function MosqueMapClient() {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const clusterGroup = useRef<L.MarkerClusterGroup | null>(null);
  const [selectedMosque, setSelectedMosque] = useState<SelectedMosque | null>(null);
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null);
  const [mapBounds, setMapBounds] = useState<{
    south: number;
    west: number;
    north: number;
    east: number;
  } | null>(null);
  const { user } = useAuth();
  const supabase = createClient();

  // Get user location
  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserLocation([pos.coords.latitude, pos.coords.longitude]);
        },
        () => {
          // Fallback to Kuala Lumpur
          setUserLocation([3.139, 101.6869]);
        }
      );
    } else {
      setUserLocation([3.139, 101.6869]);
    }
  }, []);

  // Fetch mosques from Overpass API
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
    staleTime: 24 * 60 * 60 * 1000, // 24 hours
  });

  // Fetch user's visited mosques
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
      ((data || []) as unknown as Array<{ mosque_id: string; mosques: { osm_id: string | null } | null }>).forEach((log) => {
        const osmId = log.mosques?.osm_id;
        if (osmId) {
          visits[osmId] = (visits[osmId] || 0) + 1;
        }
      });
      return visits;
    },
    enabled: !!user,
  });

  const handleBoundsChange = useCallback(() => {
    if (mapInstance.current) {
      const bounds = mapInstance.current.getBounds();
      setMapBounds({
        south: bounds.getSouth(),
        west: bounds.getWest(),
        north: bounds.getNorth(),
        east: bounds.getEast(),
      });
    }
  }, []);

  // Initialize map
  useEffect(() => {
    if (!mapRef.current || !userLocation || mapInstance.current) return;

    const map = L.map(mapRef.current, {
      center: userLocation,
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    // User location marker
    L.circleMarker(userLocation, {
      color: "#3b82f6",
      fillColor: "#3b82f6",
      fillOpacity: 0.8,
      radius: 8,
    })
      .addTo(map)
      .bindPopup("You are here");

    // Create marker cluster group
    const cluster = L.markerClusterGroup({
      maxClusterRadius: 50,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
    });
    map.addLayer(cluster);
    clusterGroup.current = cluster;

    mapInstance.current = map;

    // Initial bounds
    handleBoundsChange();

    map.on("moveend", handleBoundsChange);

    return () => {
      map.remove();
      mapInstance.current = null;
    };
  }, [userLocation, handleBoundsChange]);

  // Update markers when mosques data changes
  useEffect(() => {
    if (!clusterGroup.current || !mosques) return;

    clusterGroup.current.clearLayers();

    mosques.forEach((mosque) => {
      const visitCount = visitedMosques?.[mosque.osm_id] || 0;
      const isVisited = visitCount > 0;

      const marker = L.marker([mosque.lat, mosque.lng], {
        icon: createMosqueIcon(isVisited, visitCount),
      });

      marker.on("click", () => {
        setSelectedMosque({
          ...mosque,
          visitCount,
        });
      });

      marker.bindTooltip(mosque.name, {
        direction: "top",
        offset: [0, -32],
      });

      clusterGroup.current?.addLayer(marker);
    });
  }, [mosques, visitedMosques]);

  const centerOnUser = () => {
    if (mapInstance.current && userLocation) {
      mapInstance.current.flyTo(userLocation, 14);
    }
  };

  if (!userLocation) {
    return (
      <div className="flex flex-col items-center justify-center h-[calc(100vh-8rem)] gap-4">
        <Skeleton className="w-full h-full rounded-lg" />
        <p className="text-sm text-gray-500">Getting your location...</p>
      </div>
    );
  }

  return (
    <div className="relative h-[calc(100vh-8rem)] md:h-[calc(100vh-4rem)]">
      {/* Map */}
      <div ref={mapRef} className="w-full h-full rounded-lg overflow-hidden" />

      {/* Controls */}
      <div className="absolute top-4 right-4 z-[1000] flex flex-col gap-2">
        <Button
          size="icon"
          variant="outline"
          className="bg-white shadow-lg"
          onClick={centerOnUser}
          title="Center on my location"
        >
          <Navigation className="h-4 w-4" />
        </Button>
      </div>

      {/* Mosque Info Panel */}
      {selectedMosque && (
        <div className="absolute bottom-4 left-4 right-4 z-[1000] md:left-auto md:right-4 md:bottom-4 md:w-80">
          <Card className="shadow-xl">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-emerald-600" />
                  <CardTitle className="text-base">{selectedMosque.name}</CardTitle>
                </div>
                <button
                  onClick={() => setSelectedMosque(null)}
                  className="text-gray-400 hover:text-gray-600"
                >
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
                <div className="text-sm text-gray-500">
                  {getLanternStage(selectedMosque.streak || 0).name} ·{" "}
                  {getLanternStage(selectedMosque.streak || 0).description}
                </div>
              )}

              <div className="text-xs text-gray-400">
                {selectedMosque.lat.toFixed(4)}, {selectedMosque.lng.toFixed(4)}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Legend */}
      <div className="absolute top-4 left-4 z-[1000]">
        <Card className="bg-white/95 backdrop-blur-sm shadow-lg">
          <CardContent className="p-3 space-y-1">
            <div className="flex items-center gap-2 text-xs">
              <div className="w-3 h-3 rounded-full bg-emerald-600" />
              <span>Visited</span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <div className="w-3 h-3 rounded-full bg-gray-400" />
              <span>Not visited</span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <div className="w-3 h-3 rounded-full bg-blue-500" />
              <span>Your location</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
