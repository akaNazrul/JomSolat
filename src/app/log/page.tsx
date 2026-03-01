"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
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
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Camera, Download, Share2, MapPin, Clock, Loader2 } from "lucide-react";
import { getPrayerTypeLabel } from "@/lib/utils";

const prayerLogSchema = z.object({
  prayer_type: z.enum(["fardhu", "tarawih", "sunat", "tahajjud"]),
  rakaat: z.number().min(1, "At least 1 rakaat").max(100, "Maximum 100 rakaat"),
  mosque_id: z.string().optional(),
  duration_mins: z.number().min(0).max(300).optional(),
  logged_at: z.string().min(1, "Please select date and time"),
});

type PrayerLogFormData = z.infer<typeof prayerLogSchema>;

const PRAYER_TYPES = [
  { value: "fardhu", label: "Fardhu" },
  { value: "tarawih", label: "Tarawih" },
  { value: "sunat", label: "Sunat" },
  { value: "tahajjud", label: "Tahajjud" },
];

const DEFAULT_RAKAAT: Record<string, number> = {
  fardhu: 4,
  tarawih: 8,
  sunat: 2,
  tahajjud: 2,
};

export default function LogPrayerPage() {
  const router = useRouter();
  const { user } = useAuth();
  const supabase = createClient();
  const queryClient = useQueryClient();
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [generatedCard, setGeneratedCard] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      logged_at: new Date().toISOString().slice(0, 16),
    },
  });

  const prayerType = watch("prayer_type");

  // Fetch mosques for selection
  const { data: mosques } = useQuery({
    queryKey: ["mosques-list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("mosques")
        .select("id, name")
        .order("name")
        .limit(100);
      return (data || []) as unknown as Array<{ id: string; name: string }>;
    },
  });

  // Update rakaat default when prayer type changes
  const handlePrayerTypeChange = (value: string) => {
    setValue("prayer_type", value as PrayerLogFormData["prayer_type"]);
    setValue("rakaat", DEFAULT_RAKAAT[value] || 2);
  };

  // Photo upload handler
  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        toast.error("Photo must be less than 10 MB");
        return;
      }
      if (!file.type.startsWith("image/")) {
        toast.error("Please upload an image file (JPG or PNG)");
        return;
      }
      setPhotoFile(file);
      const reader = new FileReader();
      reader.onloadend = () => setPhotoPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  // Prayer log mutation
  const logMutation = useMutation({
    mutationFn: async (data: PrayerLogFormData) => {
      if (!user) throw new Error("Not authenticated");

      let photoUrl: string | null = null;

      // Upload photo if provided
      if (photoFile) {
        const formData = new FormData();
        formData.append("file", photoFile);
        const uploadRes = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        if (uploadRes.ok) {
          const uploadData = await uploadRes.json();
          photoUrl = uploadData.url;
        }
      }

      // Insert prayer log
      const { data: prayerLog, error } = await supabase
        .from("prayer_logs")
        .insert({
          user_id: user.id,
          prayer_type: data.prayer_type,
          rakaat: data.rakaat,
          mosque_id: data.mosque_id || null,
          duration_mins: data.duration_mins || null,
          logged_at: new Date(data.logged_at).toISOString(),
          photo_url: photoUrl,
        })
        .select()
        .single();

      if (error) throw error;

      // Update streak if mosque is selected
      if (data.mosque_id) {
        await fetch("/api/streaks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: user.id,
            mosque_id: data.mosque_id,
          }),
        });
      }

      return { ...data, photo_url: photoUrl, mosque_id: data.mosque_id || null, logged_at: new Date(data.logged_at).toISOString() };
    },
    onSuccess: async (prayerLog) => {
      toast.success("Prayer logged successfully! 🤲");
      queryClient.invalidateQueries({ queryKey: ["recent-prayers"] });
      queryClient.invalidateQueries({ queryKey: ["user-stats"] });
      queryClient.invalidateQueries({ queryKey: ["prayer-heatmap"] });

      // Generate activity card
      setGenerating(true);
      try {
        const mosqueData = mosques?.find((m) => m.id === prayerLog.mosque_id);
        const res = await fetch("/api/card/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prayer_type: prayerLog.prayer_type,
            rakaat: prayerLog.rakaat,
            mosque_name: mosqueData?.name || "Home",
            logged_at: prayerLog.logged_at,
            display_name: user?.user_metadata?.display_name || "Muslim",
            photo_url: prayerLog.photo_url,
          }),
        });
        if (res.ok) {
          const blob = await res.blob();
          setGeneratedCard(URL.createObjectURL(blob));
        }
      } catch {
        // Card generation is optional, don't fail the whole flow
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

  const downloadCard = () => {
    if (generatedCard) {
      const a = document.createElement("a");
      a.href = generatedCard;
      a.download = `jomsolat-${prayerType}-${new Date().toISOString().split("T")[0]}.png`;
      a.click();
    }
  };

  const shareCard = async () => {
    if (generatedCard && navigator.share) {
      try {
        const response = await fetch(generatedCard);
        const blob = await response.blob();
        const file = new File([blob], "jomsolat-prayer.png", { type: "image/png" });
        await navigator.share({
          title: "My Prayer Activity — JomSolat",
          text: `I just completed ${watch("rakaat")} rakaat of ${getPrayerTypeLabel(prayerType)}! 🤲`,
          files: [file],
        });
      } catch {
        toast.info("Share cancelled");
      }
    } else {
      downloadCard();
    }
  };

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center">
        <p className="text-gray-500 mb-4">Please sign in to log prayers</p>
        <Button onClick={() => router.push("/auth/login?redirectTo=/log")}>Sign In</Button>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-6 md:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Log Prayer</h1>
        <p className="text-sm text-gray-500">Record your prayer and generate a shareable card</p>
      </div>

      {!generatedCard ? (
        <Card>
          <CardHeader>
            <CardTitle>Prayer Details</CardTitle>
            <CardDescription>Fill in the details of your prayer session</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              {/* Prayer Type */}
              <div className="space-y-2">
                <Label>Prayer Type</Label>
                <div className="grid grid-cols-2 gap-2">
                  {PRAYER_TYPES.map((type) => (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => handlePrayerTypeChange(type.value)}
                      className={`px-4 py-3 rounded-lg border text-sm font-medium transition-colors ${
                        prayerType === type.value
                          ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                          : "border-gray-200 text-gray-600 hover:bg-gray-50"
                      }`}
                    >
                      {type.label}
                    </button>
                  ))}
                </div>
                {errors.prayer_type && (
                  <p className="text-sm text-red-500">{errors.prayer_type.message}</p>
                )}
              </div>

              {/* Rakaat */}
              <div className="space-y-2">
                <Label htmlFor="rakaat">Rakaat Count</Label>
                <Input
                  id="rakaat"
                  type="number"
                  min={1}
                  max={100}
                  {...register("rakaat")}
                />
                {errors.rakaat && (
                  <p className="text-sm text-red-500">{errors.rakaat.message}</p>
                )}
              </div>

              {/* Mosque Selection */}
              <div className="space-y-2">
                <Label htmlFor="mosque">
                  <MapPin className="inline h-4 w-4 mr-1" />
                  Mosque (optional)
                </Label>
                <Select
                  id="mosque"
                  options={[
                    { value: "", label: "Home / Not at mosque" },
                    ...(mosques || []).map((m) => ({ value: m.id, label: m.name })),
                  ]}
                  {...register("mosque_id")}
                />
              </div>

              {/* Duration */}
              <div className="space-y-2">
                <Label htmlFor="duration">
                  <Clock className="inline h-4 w-4 mr-1" />
                  Duration in minutes (optional)
                </Label>
                <Input
                  id="duration"
                  type="number"
                  min={0}
                  max={300}
                  placeholder="e.g. 15"
                  {...register("duration_mins")}
                />
              </div>

              {/* Date/Time */}
              <div className="space-y-2">
                <Label htmlFor="logged_at">Date & Time</Label>
                <Input
                  id="logged_at"
                  type="datetime-local"
                  {...register("logged_at")}
                />
                {errors.logged_at && (
                  <p className="text-sm text-red-500">{errors.logged_at.message}</p>
                )}
              </div>

              {/* Photo Upload */}
              <div className="space-y-2">
                <Label>
                  <Camera className="inline h-4 w-4 mr-1" />
                  Background Photo (optional)
                </Label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-gray-200 rounded-lg p-4 text-center cursor-pointer hover:border-emerald-300 transition-colors"
                >
                  {photoPreview ? (
                    <img
                      src={photoPreview}
                      alt="Preview"
                      className="mx-auto max-h-32 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="text-gray-400">
                      <Camera className="h-8 w-8 mx-auto mb-2" />
                      <p className="text-sm">Click to upload photo</p>
                      <p className="text-xs">JPG/PNG, max 10 MB</p>
                    </div>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={logMutation.isPending}
              >
                {logMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Logging prayer...
                  </>
                ) : (
                  "Log Prayer & Generate Card"
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        /* Generated Card View */
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              ✨ Prayer Card Generated
            </CardTitle>
            <CardDescription>Share your ibadah with the community</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {generating ? (
              <div className="flex flex-col items-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-600 mb-3" />
                <p className="text-sm text-gray-500">Generating your prayer card...</p>
              </div>
            ) : (
              <>
                <div className="rounded-xl overflow-hidden border border-gray-200">
                  <img
                    src={generatedCard}
                    alt="Prayer activity card"
                    className="w-full"
                  />
                </div>

                <div className="flex gap-2">
                  <Button onClick={downloadCard} variant="outline" className="flex-1">
                    <Download className="h-4 w-4 mr-2" />
                    Download
                  </Button>
                  <Button onClick={shareCard} className="flex-1">
                    <Share2 className="h-4 w-4 mr-2" />
                    Share
                  </Button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Badge>{getPrayerTypeLabel(prayerType)}</Badge>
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
                  Log Another Prayer
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
