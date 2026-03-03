"use client";

import { useRef } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { getLanternStage, formatDate, getPrayerTypeLabel } from "@/lib/utils";
import PrayerHeatmap from "@/components/heatmap/prayer-heatmap";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  User,
  Flame,
  LogOut,
  Settings,
  Camera,
  Mail,
} from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";

export default function ProfilePage() {
  const { user, loading: authLoading, signOut } = useAuth();
  const supabase = createClient();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const t = useTranslations("profile");

  // Fetch user profile
  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase
        .from("users")
        .select("*")
        .eq("id", user.id)
        .single();
      return data as { id: string; display_name: string; avatar_url: string | null; created_at: string } | null;
    },
    enabled: !!user,
  });

  // Fetch prayer stats
  const { data: stats } = useQuery({
    queryKey: ["profile-stats", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data: logs } = await supabase
        .from("prayer_logs")
        .select("rakaat, logged_at, mosque_id")
        .eq("user_id", user.id);

      const { data: streaks } = await supabase
        .from("mosque_streaks")
        .select("current_streak, longest_streak")
        .eq("user_id", user.id);

      const typedLogs = (logs || []) as unknown as Array<{ rakaat: number; logged_at: string; mosque_id: string | null }>;
      const typedStreaks = (streaks || []) as unknown as Array<{ current_streak: number; longest_streak: number }>;

      const totalPrayers = typedLogs.length;
      const totalRakaat = typedLogs.reduce((sum, l) => sum + (l.rakaat || 0), 0);
      const uniqueMosques = new Set(typedLogs.map((l) => l.mosque_id).filter(Boolean)).size;
      const bestStreak = typedStreaks.reduce((max, s) => Math.max(max, s.longest_streak), 0);
      const currentStreak = typedStreaks.reduce((max, s) => Math.max(max, s.current_streak), 0);

      return { totalPrayers, totalRakaat, uniqueMosques, bestStreak, currentStreak };
    },
    enabled: !!user,
  });

  // Fetch heatmap data
  const { data: heatmapData } = useQuery({
    queryKey: ["heatmap", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const year = new Date().getFullYear();
      const { data } = await supabase
        .from("prayer_logs")
        .select("logged_at")
        .eq("user_id", user.id)
        .gte("logged_at", `${year}-01-01`)
        .lte("logged_at", `${year}-12-31`);

      const typedData = (data || []) as unknown as Array<{ logged_at: string }>;
      const dayCount: Record<string, number> = {};
      typedData.forEach((log) => {
        const day = log.logged_at.split("T")[0];
        dayCount[day] = (dayCount[day] || 0) + 1;
      });

      return Object.entries(dayCount).map(([date, count]) => ({ date, count }));
    },
    enabled: !!user,
  });

  // Fetch recent prayers
  const { data: recentPrayers } = useQuery({
    queryKey: ["recent-prayers-profile", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data } = await supabase
        .from("prayer_logs")
        .select("id, prayer_type, rakaat, logged_at, mosques(name)")
        .eq("user_id", user.id)
        .order("logged_at", { ascending: false })
        .limit(10);
      return (data || []) as unknown as Array<{
        id: string;
        prayer_type: string;
        rakaat: number;
        logged_at: string;
        mosques: { name: string } | null;
      }>;
    },
    enabled: !!user,
  });

  // Upload avatar
  const uploadAvatar = useMutation({
    mutationFn: async (file: File) => {
      if (!user) throw new Error("Not authenticated");
      if (!file.type.startsWith("image/")) throw new Error("Only image files are allowed");
      if (file.size > 5 * 1024 * 1024) throw new Error("Image must be less than 5 MB");

      const ext = file.name.split(".").pop() || "jpg";
      const filename = `avatars/${user.id}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("prayer-photos")
        .upload(filename, file, { contentType: file.type, upsert: true });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("prayer-photos").getPublicUrl(filename);

      const { error: updateError } = await supabase
        .from("users")
        .update({ avatar_url: publicUrl })
        .eq("id", user.id);

      if (updateError) throw updateError;
      return publicUrl;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Profile picture updated");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to upload profile picture");
    },
  });

  // Use Gmail (Google) avatar
  const useGmailAvatar = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Not authenticated");
      const googleAvatarUrl =
        user.user_metadata?.avatar_url ||
        user.user_metadata?.picture;
      if (!googleAvatarUrl) throw new Error("No Google profile picture found");

      const { error } = await supabase
        .from("users")
        .update({ avatar_url: googleAvatarUrl })
        .eq("id", user.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Switched to Gmail profile picture");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to use Gmail picture");
    },
  });

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadAvatar.mutate(file);
  };

  const handleSignOut = async () => {
    await signOut();
    window.location.href = "/";
  };

  if (authLoading || profileLoading) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-2xl space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="w-16 h-16 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-4 w-48" />
          </div>
        </div>
        <Skeleton className="h-32" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <User className="h-12 w-12 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
        <h2 className="text-xl font-semibold mb-2">{t("signInToView")}</h2>
        <p className="text-gray-500 dark:text-gray-400">{t("trackPrayers")}</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-2xl space-y-6">
      {/* Profile Header */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar className="h-16 w-16">
                <AvatarImage src={profile?.avatar_url || undefined} />
                <AvatarFallback className="text-lg">
                  {(profile?.display_name || user.email || "U")[0].toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadAvatar.isPending}
                className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md hover:bg-emerald-700 transition-colors disabled:opacity-50"
                title="Upload photo"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileSelect}
              />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold">
                  {profile?.display_name || "User"}
                </h1>
                <Link
                  href="/settings"
                  className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
                  title="Edit in Settings"
                >
                  <Settings className="h-3.5 w-3.5" />
                </Link>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400">{user.email}</p>
              <p className="text-xs text-gray-400 dark:text-gray-500">
                {t("joined")} {profile?.created_at ? formatDate(profile.created_at) : t("recently")}
              </p>
              {(uploadAvatar.isPending || useGmailAvatar.isPending) && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">{t("updatingPhoto")}</p>
              )}
              {(user.user_metadata?.avatar_url || user.user_metadata?.picture) && (
                <button
                  onClick={() => useGmailAvatar.mutate()}
                  disabled={useGmailAvatar.isPending}
                  className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 mt-1 disabled:opacity-50"
                >
                  <Mail className="h-3 w-3" />
                  Use Gmail photo
                </button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-2xl font-bold text-emerald-600">
              {stats?.totalPrayers || 0}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("prayers")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-2xl font-bold text-blue-600">
              {stats?.totalRakaat || 0}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">Total Rakaat</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-2xl font-bold text-purple-600">
              {stats?.uniqueMosques || 0}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("mosques")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <div className="flex items-center justify-center gap-1">
              <Flame className="h-4 w-4 text-orange-500" />
              <p className="text-2xl font-bold text-orange-500">
                {stats?.currentStreak || 0}
              </p>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("currentStreak")}</p>
          </CardContent>
        </Card>
      </div>

      {/* Overview Content */}
      <div className="space-y-4">
          {/* Current Lantern */}
          {stats?.currentStreak !== undefined && stats.currentStreak > 0 && (
            <Card>
              <CardContent className="p-4 flex items-center gap-4">
                <div
                  className="w-12 h-12 rounded-full flex items-center justify-center"
                  style={{
                    backgroundColor: `${getLanternStage(stats.currentStreak).color}20`,
                  }}
                >
                  <Flame
                    className="h-6 w-6"
                    style={{ color: getLanternStage(stats.currentStreak).color }}
                  />
                </div>
                <div>
                  <p className="font-medium">
                    {getLanternStage(stats.currentStreak).name}
                  </p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {getLanternStage(stats.currentStreak).description}
                  </p>
                </div>
                <Badge variant="gold" className="ml-auto">
                  Best: {stats.bestStreak} days
                </Badge>
              </CardContent>
            </Card>
          )}

          {/* Recent Prayers */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t("recentPrayers")}</CardTitle>
            </CardHeader>
            <CardContent>
              {(!recentPrayers || recentPrayers.length === 0) ? (
                <p className="text-sm text-gray-500 dark:text-gray-400 py-4 text-center">
                  {t("noPrayersYet")}
                </p>
              ) : (
                <div className="space-y-2">
                  {recentPrayers.map((prayer) => {
                    const mosqueData = prayer.mosques as unknown as { name: string } | null;
                    return (
                      <div
                        key={prayer.id}
                        className="flex items-center justify-between py-2 border-b last:border-0 dark:border-gray-700"
                      >
                        <div>
                          <p className="text-sm font-medium">
                            {getPrayerTypeLabel(prayer.prayer_type)}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            {mosqueData?.name || t("noMosque")} · {prayer.rakaat} rakaat
                          </p>
                        </div>
                        <p className="text-xs text-gray-400 dark:text-gray-500">
                          {formatDate(prayer.logged_at)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Prayer Heatmap */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{t("prayerActivity")}</CardTitle>
              <CardDescription>
                Your prayer frequency throughout {new Date().getFullYear()}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PrayerHeatmap data={heatmapData || []} />
            </CardContent>
          </Card>
        </div>

      {/* Sign Out */}
      <Button
        variant="outline"
        onClick={handleSignOut}
        className="w-full text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-900/20"
      >
        <LogOut className="h-4 w-4 mr-2" />
        Sign Out
      </Button>
    </div>
  );
}
