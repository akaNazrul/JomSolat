"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { getLanternStage, formatDate, getPrayerTypeLabel } from "@/lib/utils";
import PrayerHeatmap from "@/components/heatmap/prayer-heatmap";
import SurahIdentifier from "@/components/surah/surah-identifier";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  User,
  Calendar,
  Flame,
  MapPin,
  BookOpen,
  LogOut,
  Edit3,
  Check,
  X,
} from "lucide-react";
import { toast } from "sonner";

type Tab = "overview" | "heatmap" | "surah";

export default function ProfilePage() {
  const { user, loading: authLoading, signOut } = useAuth();
  const supabase = createClient();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState("");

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

  // Update profile mutation
  const updateProfile = useMutation({
    mutationFn: async (displayName: string) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase
        .from("users")
        .update({ display_name: displayName })
        .eq("id", user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      setIsEditing(false);
      toast.success("Profile updated!");
    },
    onError: () => {
      toast.error("Failed to update profile");
    },
  });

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
        <User className="h-12 w-12 mx-auto text-gray-300 mb-4" />
        <h2 className="text-xl font-semibold mb-2">Sign in to view your profile</h2>
        <p className="text-gray-500">Track your prayers, streaks, and progress.</p>
      </div>
    );
  }

  const tabs: { value: Tab; label: string; icon: React.ReactNode }[] = [
    { value: "overview", label: "Overview", icon: <User className="h-4 w-4" /> },
    { value: "heatmap", label: "Heatmap", icon: <Calendar className="h-4 w-4" /> },
    { value: "surah", label: "AI Surah", icon: <BookOpen className="h-4 w-4" /> },
  ];

  return (
    <div className="container mx-auto px-4 py-8 max-w-2xl space-y-6">
      {/* Profile Header */}
      <Card>
        <CardContent className="p-6">
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16">
              <AvatarImage src={profile?.avatar_url || undefined} />
              <AvatarFallback className="text-lg">
                {(profile?.display_name || user.email || "U")[0].toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1">
              {isEditing ? (
                <div className="flex items-center gap-2">
                  <Input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="h-8 text-sm"
                    autoFocus
                  />
                  <button
                    onClick={() => updateProfile.mutate(editName)}
                    className="text-emerald-600 hover:text-emerald-700"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setIsEditing(false)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-bold">
                    {profile?.display_name || "User"}
                  </h1>
                  <button
                    onClick={() => {
                      setEditName(profile?.display_name || "");
                      setIsEditing(true);
                    }}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <p className="text-sm text-gray-500">{user.email}</p>
              <p className="text-xs text-gray-400">
                Joined {profile?.created_at ? formatDate(profile.created_at) : "recently"}
              </p>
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
            <p className="text-xs text-gray-500">Prayers</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-2xl font-bold text-blue-600">
              {stats?.totalRakaat || 0}
            </p>
            <p className="text-xs text-gray-500">Total Rakaat</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 text-center">
            <p className="text-2xl font-bold text-purple-600">
              {stats?.uniqueMosques || 0}
            </p>
            <p className="text-xs text-gray-500">Mosques</p>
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
            <p className="text-xs text-gray-500">Current Streak</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b">
        {tabs.map((tab) => (
          <button
            key={tab.value}
            onClick={() => setActiveTab(tab.value)}
            className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.value
                ? "border-emerald-600 text-emerald-600"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === "overview" && (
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
                  <p className="text-sm text-gray-500">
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
              <CardTitle className="text-base">Recent Prayers</CardTitle>
            </CardHeader>
            <CardContent>
              {(!recentPrayers || recentPrayers.length === 0) ? (
                <p className="text-sm text-gray-500 py-4 text-center">
                  No prayers logged yet
                </p>
              ) : (
                <div className="space-y-2">
                  {recentPrayers.map((prayer) => {
                    const mosqueData = prayer.mosques as unknown as { name: string } | null;
                    return (
                      <div
                        key={prayer.id}
                        className="flex items-center justify-between py-2 border-b last:border-0"
                      >
                        <div>
                          <p className="text-sm font-medium">
                            {getPrayerTypeLabel(prayer.prayer_type)}
                          </p>
                          <p className="text-xs text-gray-500">
                            {mosqueData?.name || "No mosque"} · {prayer.rakaat} rakaat
                          </p>
                        </div>
                        <p className="text-xs text-gray-400">
                          {formatDate(prayer.logged_at)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "heatmap" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Prayer Activity</CardTitle>
            <CardDescription>
              Your prayer frequency throughout {new Date().getFullYear()}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PrayerHeatmap data={heatmapData || []} />
          </CardContent>
        </Card>
      )}

      {activeTab === "surah" && (
        <SurahIdentifier />
      )}

      {/* Sign Out */}
      <Button
        variant="outline"
        onClick={handleSignOut}
        className="w-full text-red-600 hover:text-red-700 hover:bg-red-50"
      >
        <LogOut className="h-4 w-4 mr-2" />
        Sign Out
      </Button>
    </div>
  );
}
