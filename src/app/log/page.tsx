"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod/v4";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Camera, Download, Share2, MapPin, Clock, Loader2, Image, X, Check, Navigation, ChevronDown } from "lucide-react";
import { getPrayerTypeLabel } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------
const prayerLogSchema = z
  .object({
    prayer_type: z.enum(["fardhu", "tarawih", "sunat", "tahajjud", "other"]),
    custom_prayer_type: z.string().optional(),
    rakaat: z.number().min(1, "At least 1 rakaat").max(100, "Maximum 100 rakaat"),
    mosque_selection: z.string().optional(), // "none" | "other" | mosque-osm-id
    custom_mosque_name: z.string().optional(),
    duration_mins: z.number().min(0).max(300).optional(),
    logged_at: z.string().min(1, "Please select date and time"),
  })
  .refine(
    (data) => {
      if (data.prayer_type === "other") {
        return !!data.custom_prayer_type?.trim();
      }
      return true;
    },
    { message: "Please enter the prayer name", path: ["custom_prayer_type"] }
  )
  .refine(
    (data) => {
      if (data.mosque_selection === "other") {
        return !!data.custom_mosque_name?.trim();
      }
      return true;
    },
    { message: "Please enter the place name", path: ["custom_mosque_name"] }
  );

type PrayerLogFormData = z.infer<typeof prayerLogSchema>;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const PRAYER_TYPES = [
  { value: "fardhu", label: "Fardhu", emoji: "🕌" },
  { value: "tarawih", label: "Tarawih", emoji: "🌙" },
  { value: "sunat", label: "Sunat", emoji: "☀️" },
  { value: "tahajjud", label: "Tahajjud", emoji: "🌟" },
  { value: "other", label: "Other", emoji: "🤲" },
] as const;

const DEFAULT_RAKAAT: Record<string, number> = {
  fardhu: 4,
  tarawih: 8,
  sunat: 2,
  tahajjud: 2,
  other: 2,
};

const RAKAAT_PRESETS: Record<string, number[]> = {
  fardhu: [2, 3, 4],       // Subuh=2, Maghrib=3, Zohor/Asar/Isyak=4
  tarawih: [8, 20],         // common counts
  sunat: [2, 4, 12],        // Rawatib=2/4, Dhuha max=12
  tahajjud: [2, 4, 8, 11],  // common night prayer counts
  other: [2, 4],             // generic
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Haversine distance in metres */
function haversineMetres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(metres: number): string {
  if (metres < 1000) return `${Math.round(metres)}m`;
  return `${(metres / 1000).toFixed(1)}km`;
}

/** Build bounding box ~2 km around a point */
function toBbox(lat: number, lng: number, radiusKm = 2) {
  const dLat = radiusKm / 111.32;
  const dLng = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  return {
    south: (lat - dLat).toFixed(6),
    north: (lat + dLat).toFixed(6),
    west: (lng - dLng).toFixed(6),
    east: (lng + dLng).toFixed(6),
  };
}

interface NearbyMosque {
  osm_id: string;
  name: string;
  lat: number;
  lng: number;
  distance: number; // metres
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function LogPrayerPage() {
  const router = useRouter();
  const t = useTranslations("log");
  const { user } = useAuth();
  const supabase = createClient();
  const queryClient = useQueryClient();

  // Photo state
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // Card state
  const [generatedCard, setGeneratedCard] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  // Geolocation state
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  // Date/time confirm state
  const [dateTimeDraft, setDateTimeDraft] = useState(new Date().toISOString().slice(0, 16));
  const [dateTimeConfirmed, setDateTimeConfirmed] = useState(true); // starts confirmed with default

  // Mosque dropdown open/close
  const [mosqueListOpen, setMosqueListOpen] = useState(false);

  // -----------------------------------------------------------------------
  // Form
  // -----------------------------------------------------------------------
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<PrayerLogFormData>({
    resolver: zodResolver(prayerLogSchema),
    defaultValues: {
      prayer_type: "fardhu",
      rakaat: 4,
      mosque_selection: "none",
      logged_at: new Date().toISOString().slice(0, 16),
    },
  });

  const prayerType = watch("prayer_type");
  const mosqueSelection = watch("mosque_selection");
  const currentRakaat = watch("rakaat");

  // -----------------------------------------------------------------------
  // Geolocation
  // -----------------------------------------------------------------------
  useEffect(() => {
    if (!navigator.geolocation) {
      setGeoError("Geolocation is not supported by your browser");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setGeoError("Location access denied");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  // -----------------------------------------------------------------------
  // Fetch nearby mosques via /api/mosques
  // -----------------------------------------------------------------------
  const { data: nearbyMosques, isLoading: mosquesLoading } = useQuery({
    queryKey: ["nearby-mosques", userCoords?.lat, userCoords?.lng],
    enabled: !!userCoords,
    queryFn: async () => {
      if (!userCoords) return [];
      const bbox = toBbox(userCoords.lat, userCoords.lng);
      const res = await fetch(
        `/api/mosques?south=${bbox.south}&west=${bbox.west}&north=${bbox.north}&east=${bbox.east}`
      );
      if (!res.ok) return [];
      const json = await res.json();
      const list: NearbyMosque[] = (json.mosques || [])
        .map((m: { osm_id: string; name: string; lat: number; lng: number }) => ({
          ...m,
          distance: haversineMetres(userCoords.lat, userCoords.lng, m.lat, m.lng),
        }))
        .sort((a: NearbyMosque, b: NearbyMosque) => a.distance - b.distance);
      return list;
    },
    staleTime: 5 * 60_000,
  });

  // -----------------------------------------------------------------------
  // Prayer type change → update rakaat default
  // -----------------------------------------------------------------------
  const handlePrayerTypeChange = useCallback(
    (value: string) => {
      setValue("prayer_type", value as PrayerLogFormData["prayer_type"]);
      setValue("rakaat", DEFAULT_RAKAAT[value] || 2);
      if (value !== "other") {
        setValue("custom_prayer_type", undefined);
      }
    },
    [setValue]
  );

  // -----------------------------------------------------------------------
  // Date/time confirm
  // -----------------------------------------------------------------------
  const handleDateTimeConfirm = useCallback(() => {
    setValue("logged_at", dateTimeDraft);
    setDateTimeConfirmed(true);
  }, [dateTimeDraft, setValue]);

  // -----------------------------------------------------------------------
  // Photo handlers
  // -----------------------------------------------------------------------
  const handlePhotoChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Photo must be less than 10 MB");
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file");
      return;
    }
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onloadend = () => setPhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  }, []);

  const clearPhoto = useCallback(() => {
    setPhotoFile(null);
    setPhotoPreview(null);
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (galleryInputRef.current) galleryInputRef.current.value = "";
  }, []);

  // -----------------------------------------------------------------------
  // Submit mutation
  // -----------------------------------------------------------------------
  const logMutation = useMutation({
    mutationFn: async (data: PrayerLogFormData) => {
      if (!user) throw new Error("Not authenticated");

      let photoUrl: string | null = null;

      // Upload photo if provided
      if (photoFile) {
        const formData = new FormData();
        formData.append("file", photoFile);
        const uploadRes = await fetch("/api/upload", { method: "POST", body: formData });
        if (uploadRes.ok) {
          const uploadData = await uploadRes.json();
          photoUrl = uploadData.url;
        }
      }

      // Determine mosque_id — only real mosque IDs from the API can be streaked.
      // "none" and "other" mean no real mosque_id.
      const isRealMosque = data.mosque_selection && data.mosque_selection !== "none" && data.mosque_selection !== "other";

      // If it's a real mosque from the API, we need its DB id — upsert into mosques table
      let mosqueId: string | null = null;
      if (isRealMosque && nearbyMosques) {
        const selected = nearbyMosques.find((m) => m.osm_id === data.mosque_selection);
        if (selected) {
          // Upsert mosque into DB so we have a proper UUID
          const { data: upserted } = await supabase
            .from("mosques")
            .upsert(
              { name: selected.name, lat: selected.lat, lng: selected.lng, osm_id: selected.osm_id },
              { onConflict: "osm_id" }
            )
            .select("id")
            .single();
          mosqueId = upserted?.id ?? null;
        }
      }

      // Insert prayer log
      const { error } = await supabase
        .from("prayer_logs")
        .insert({
          user_id: user.id,
          prayer_type: data.prayer_type,
          rakaat: data.rakaat,
          mosque_id: mosqueId,
          duration_mins: data.duration_mins ?? null,
          logged_at: new Date(data.logged_at).toISOString(),
          photo_url: photoUrl,
        })
        .select()
        .single();

      if (error) throw error;

      // Update streak if a real mosque was selected
      if (mosqueId) {
        await fetch("/api/streaks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: user.id, mosque_id: mosqueId }),
        });
      }

      // Determine display name for the mosque on the card
      let mosqueName = "Home";
      if (data.mosque_selection === "other" && data.custom_mosque_name?.trim()) {
        mosqueName = data.custom_mosque_name.trim();
      } else if (isRealMosque && nearbyMosques) {
        const sel = nearbyMosques.find((m) => m.osm_id === data.mosque_selection);
        if (sel) mosqueName = sel.name;
      }

      return {
        ...data,
        photo_url: photoUrl,
        mosque_name: mosqueName,
        logged_at: new Date(data.logged_at).toISOString(),
      };
    },
    onSuccess: async (result) => {
      toast.success("Prayer logged successfully! 🤲");
      queryClient.invalidateQueries({ queryKey: ["recent-prayers"] });
      queryClient.invalidateQueries({ queryKey: ["user-stats"] });
      queryClient.invalidateQueries({ queryKey: ["prayer-heatmap"] });

      // Generate activity card
      setGenerating(true);
      try {
        const res = await fetch("/api/card/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prayer_type: result.prayer_type,
            rakaat: result.rakaat,
            mosque_name: result.mosque_name,
            logged_at: result.logged_at,
            display_name: user?.user_metadata?.display_name || "Muslim",
            photo_url: result.photo_url,
            custom_prayer_type: result.custom_prayer_type,
          }),
        });
        if (res.ok) {
          const blob = await res.blob();
          setGeneratedCard(URL.createObjectURL(blob));
        }
      } catch {
        // Card generation is optional
      } finally {
        setGenerating(false);
      }
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to log prayer");
    },
  });

  const onSubmit = (data: PrayerLogFormData) => {
    logMutation.mutate(data);
  };

  // -----------------------------------------------------------------------
  // Card actions
  // -----------------------------------------------------------------------
  const downloadCard = () => {
    if (generatedCard) {
      const a = document.createElement("a");
      a.href = generatedCard;
      a.download = `jomsolat-${prayerType}-${new Date().toISOString().split("T")[0]}.svg`;
      a.click();
    }
  };

  const shareCard = async () => {
    if (generatedCard && navigator.share) {
      try {
        const response = await fetch(generatedCard);
        const blob = await response.blob();
        const file = new File([blob], "jomsolat-prayer.svg", { type: "image/svg+xml" });
        await navigator.share({
          title: "My Prayer Activity — JomSolat",
          text: `I just completed ${watch("rakaat")} rakaat of ${getPrayerTypeLabel(prayerType, watch("custom_prayer_type"))}! 🤲`,
          files: [file],
        });
      } catch {
        toast.info("Share cancelled");
      }
    } else {
      downloadCard();
    }
  };

  // -----------------------------------------------------------------------
  // Auth guard
  // -----------------------------------------------------------------------
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center">
        <p className="text-gray-500 dark:text-gray-400 mb-4">{t("signInToLog")}</p>
        <Button onClick={() => router.push("/auth/login?redirectTo=/log")}>{t("signIn")}</Button>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------
  return (
    <div className="max-w-lg mx-auto px-4 py-6 md:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">{t("subtitle")}</p>
      </div>

      {!generatedCard ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("prayerDetails")}</CardTitle>
            <CardDescription>{t("prayerDetailsDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">

              {/* ======== 1. Prayer Type ======== */}
              <div className="space-y-2">
                <Label>{t("prayerType")}</Label>
                <div className="flex flex-wrap gap-2">
                  {PRAYER_TYPES.map((type) => (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => handlePrayerTypeChange(type.value)}
                      className={`px-4 py-3 rounded-lg border text-sm font-medium transition-colors ${
                        prayerType === type.value
                          ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-600"
                          : "border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
                      }`}
                    >
                      <span className="mr-1.5">{type.emoji}</span>
                      {t(type.value)}
                    </button>
                  ))}
                </div>
                {errors.prayer_type && (
                  <p className="text-sm text-red-500">{errors.prayer_type.message}</p>
                )}

                {/* Custom prayer type input — shown when "Other" selected */}
                {prayerType === "other" && (
                  <Input
                    placeholder={t("enterPrayerName")}
                    {...register("custom_prayer_type")}
                    className="mt-2"
                  />
                )}
                {errors.custom_prayer_type && (
                  <p className="text-sm text-red-500">{errors.custom_prayer_type.message}</p>
                )}
              </div>

              {/* ======== 2. Rakaat ======== */}
              <div className="space-y-2">
                <Label htmlFor="rakaat">{t("rakaatCount")}</Label>
                <Input
                  id="rakaat"
                  type="number"
                  min={1}
                  max={100}
                  {...register("rakaat", { valueAsNumber: true })}
                />
                {/* Quick-select presets */}
                <div className="flex flex-wrap gap-2">
                  {(RAKAAT_PRESETS[prayerType] || RAKAAT_PRESETS.other).map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setValue("rakaat", count)}
                      className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                        currentRakaat === count
                          ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-600"
                          : "border-gray-200 text-gray-500 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-800"
                      }`}
                    >
                      {t("rakaatUnit", { count })}
                    </button>
                  ))}
                </div>
                {errors.rakaat && (
                  <p className="text-sm text-red-500">{errors.rakaat.message}</p>
                )}
              </div>

              {/* ======== 3. Mosque / Location ======== */}
              <div className="space-y-2">
                <Label>
                  <MapPin className="inline h-4 w-4 mr-1" />
                  {t("location")}
                </Label>

                {/* Trigger — shows current selection, click to open/close */}
                <button
                  type="button"
                  onClick={() => setMosqueListOpen((o) => !o)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-gray-300 bg-white dark:border-gray-600 dark:bg-gray-800 text-sm transition-colors hover:bg-gray-50 dark:hover:bg-gray-700"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="text-base">
                      {!mosqueSelection || mosqueSelection === "none"
                        ? "🏠"
                        : mosqueSelection === "other"
                        ? "📍"
                        : "🕌"}
                    </span>
                    <span className="truncate text-gray-700 dark:text-gray-200 font-medium">
                      {!mosqueSelection || mosqueSelection === "none"
                        ? t("homeNotMosque")
                        : mosqueSelection === "other"
                        ? t("other")
                        : nearbyMosques?.find((m) => m.osm_id === mosqueSelection)?.name ?? t("selectedMosque")}
                    </span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-gray-400 shrink-0 transition-transform ${
                      mosqueListOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {/* Collapsible list — closes once an option is picked */}
                {mosqueListOpen && (
                  <div className="max-h-52 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-700">
                    {/* Home / Not at mosque */}
                    <button
                      type="button"
                      onClick={() => {
                        setValue("mosque_selection", "none");
                        setValue("custom_mosque_name", undefined);
                        setMosqueListOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors ${
                        mosqueSelection === "none"
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                          : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                      }`}
                    >
                      <span className="text-base">🏠</span>
                      <span className="font-medium">{t("homeNotMosque")}</span>
                    </button>

                    {mosquesLoading && (
                      <div className="flex items-center gap-2 px-3 py-3 text-sm text-gray-400 dark:text-gray-500">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {t("findingMosques")}
                      </div>
                    )}

                    {geoError && !mosquesLoading && (
                      <div className="flex items-center gap-2 px-3 py-3 text-xs text-gray-400 dark:text-gray-500">
                        <Navigation className="h-3.5 w-3.5" />
                        {geoError} — {t("enableLocation")}
                      </div>
                    )}

                    {nearbyMosques?.map((mosque) => (
                      <button
                        key={mosque.osm_id}
                        type="button"
                        onClick={() => {
                          setValue("mosque_selection", mosque.osm_id);
                          setValue("custom_mosque_name", undefined);
                          setMosqueListOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors ${
                          mosqueSelection === mosque.osm_id
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                            : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-base">🕌</span>
                          <span className="truncate font-medium">{mosque.name}</span>
                        </span>
                        <span className="shrink-0 text-xs opacity-70">
                          {formatDistance(mosque.distance)}
                        </span>
                      </button>
                    ))}

                    {/* Other — custom place */}
                    <button
                      type="button"
                      onClick={() => {
                        setValue("mosque_selection", "other");
                        setMosqueListOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors ${
                        mosqueSelection === "other"
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                          : "text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                      }`}
                    >
                      <span className="text-base">📍</span>
                      <span className="font-medium">{t("other")}</span>
                    </button>
                  </div>
                )}

                {mosqueSelection === "other" && (
                  <Input
                    placeholder={t("enterPlaceName")}
                    {...register("custom_mosque_name")}
                    className="mt-2"
                  />
                )}
                {errors.custom_mosque_name && (
                  <p className="text-sm text-red-500">{errors.custom_mosque_name.message}</p>
                )}
              </div>

              {/* ======== 4. Duration (optional) ======== */}
              <div className="space-y-2">
                <Label htmlFor="duration">
                  <Clock className="inline h-4 w-4 mr-1" />
                  {t("durationMinutes")}
                </Label>
                <Input
                  id="duration"
                  type="number"
                  min={0}
                  max={300}
                  placeholder="e.g. 15"
                  {...register("duration_mins", {
                    setValueAs: (v: string) => {
                      if (v === "" || v === undefined || v === null) return undefined;
                      const n = Number(v);
                      return Number.isNaN(n) ? undefined : n;
                    },
                  })}
                />
              </div>

              {/* ======== 5. Date & Time ======== */}
              <div className="space-y-2">
                <Label htmlFor="logged_at">{t("dateTime")}</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="logged_at"
                    type="datetime-local"
                    value={dateTimeDraft}
                    onChange={(e) => {
                      setDateTimeDraft(e.target.value);
                      setDateTimeConfirmed(false);
                    }}
                    className="flex-1"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant={dateTimeConfirmed ? "secondary" : "default"}
                    onClick={handleDateTimeConfirm}
                    className="shrink-0"
                  >
                    {dateTimeConfirmed ? (
                      <>
                        <Check className="h-4 w-4 mr-1" />
                        {t("set")}
                      </>
                    ) : (
                      t("set")
                    )}
                  </Button>
                </div>
                {dateTimeConfirmed && (
                  <Badge variant="secondary" className="text-xs">
                    <Check className="h-3 w-3 mr-1" />
                    {new Date(dateTimeDraft).toLocaleString("en-MY", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: true,
                    })}
                  </Badge>
                )}
                {errors.logged_at && (
                  <p className="text-sm text-red-500">{errors.logged_at.message}</p>
                )}
              </div>

              {/* ======== 6. Photo Upload — Camera + Gallery ======== */}
              <div className="space-y-2">
                <Label>
                  <Camera className="inline h-4 w-4 mr-1" />
                  {t("photoOptional")}
                </Label>

                {photoPreview ? (
                  <div className="relative">
                    <img
                      src={photoPreview}
                      alt="Preview"
                      className="w-full max-h-48 rounded-lg object-cover"
                    />
                    <button
                      type="button"
                      onClick={clearPhoto}
                      className="absolute top-2 right-2 p-1 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="border-2 border-dashed border-gray-200 dark:border-gray-600 rounded-lg p-5 text-center space-y-3">
                    <Camera className="h-8 w-8 mx-auto text-gray-300 dark:text-gray-600" />
                    <p className="text-xs text-gray-400 dark:text-gray-500">{t("photoLimit")}</p>
                    <div className="flex justify-center gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => cameraInputRef.current?.click()}
                      >
                        <Camera className="h-4 w-4 mr-1.5" />
                        {t("takePhoto")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => galleryInputRef.current?.click()}
                      >
                        <Image className="h-4 w-4 mr-1.5" />
                        {t("gallery")}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Hidden file inputs — camera (with capture) and gallery (without) */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/heic,image/heif"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </div>

              {/* ======== Submit ======== */}
              <Button
                type="submit"
                className="w-full"
                disabled={logMutation.isPending}
              >
                {logMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    {t("loggingPrayer")}
                  </>
                ) : (
                  t("submitAndGenerate")
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        /* ======== Generated Card View ======== */
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              ✨ {t("cardGenerated")}
            </CardTitle>
            <CardDescription>{t("shareDescription")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {generating ? (
              <div className="flex flex-col items-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-600 mb-3" />
                <p className="text-sm text-gray-500 dark:text-gray-400">{t("generatingCard")}</p>
              </div>
            ) : (
              <>
                <div className="rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700">
                  <img
                    src={generatedCard}
                    alt="Prayer activity card"
                    className="w-full"
                  />
                </div>

                <div className="flex gap-2">
                  <Button onClick={downloadCard} variant="outline" className="flex-1">
                    <Download className="h-4 w-4 mr-2" />
                    {t("downloadCard")}
                  </Button>
                  <Button onClick={shareCard} className="flex-1">
                    <Share2 className="h-4 w-4 mr-2" />
                    {t("shareCard")}
                  </Button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Badge>{getPrayerTypeLabel(prayerType, watch("custom_prayer_type"))}</Badge>
                  <Badge variant="secondary">{watch("rakaat")} rakaat</Badge>
                </div>

                <Button
                  variant="ghost"
                  className="w-full"
                  onClick={() => {
                    setGeneratedCard(null);
                    setPhotoFile(null);
                    setPhotoPreview(null);
                  }}
                >
                  {t("logAnother")}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
