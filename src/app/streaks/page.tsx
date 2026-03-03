"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { getLanternStage } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Flame, TrendingUp, MapPin, Award } from "lucide-react";
import { useTranslations } from "next-intl";

interface StreakData {
  id: string;
  mosque_id: string;
  current_streak: number;
  longest_streak: number;
  last_visit: string;
  mosques: {
    name: string;
    lat: number;
    lng: number;
  } | null;
}

function LanternVisual({ streak }: { streak: number }) {
  const stage = getLanternStage(streak);
  const intensity = Math.min(streak / 40, 1);

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className="relative w-16 h-16 rounded-full flex items-center justify-center"
        style={{
          background: `radial-gradient(circle, ${stage.color}40 0%, transparent 70%)`,
        }}
      >
        <div
          className="w-10 h-10 rounded-full flex items-center justify-center animate-pulse-glow"
          style={{
            backgroundColor: `${stage.color}30`,
            boxShadow: `0 0 ${intensity * 20 + 4}px ${stage.color}60`,
          }}
        >
          <Flame
            className="h-6 w-6"
            style={{ color: stage.color }}
          />
        </div>
      </div>
      <div className="text-center">
        <p className="text-xs font-medium" style={{ color: stage.color }}>
          {stage.name}
        </p>
        <p className="text-[10px] text-gray-500 dark:text-gray-400">{stage.description}</p>
      </div>
    </div>
  );
}

export default function StreaksPage() {
  const { user, loading: authLoading } = useAuth();
  const supabase = createClient();
  const t = useTranslations("streaks");

  const { data: streaks, isLoading } = useQuery({
    queryKey: ["streaks", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("mosque_streaks")
        .select(
          `
          id,
          mosque_id,
          current_streak,
          longest_streak,
          last_visit,
          mosques (name, lat, lng)
        `
        )
        .eq("user_id", user.id)
        .order("current_streak", { ascending: false });

      if (error) throw error;
      return (data || []) as unknown as StreakData[];
    },
    enabled: !!user,
  });

  const totalCurrentStreak = streaks?.reduce((sum, s) => sum + s.current_streak, 0) || 0;
  const bestStreak = streaks?.reduce((max, s) => Math.max(max, s.longest_streak), 0) || 0;
  const activeMosques = streaks?.filter((s) => s.current_streak > 0).length || 0;

  if (authLoading || isLoading) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-4xl space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <Flame className="h-12 w-12 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
        <h2 className="text-xl font-semibold mb-2">{t("signInToView")}</h2>
        <p className="text-gray-500 dark:text-gray-400">{t("trackStreaks")}</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm">
          {t("subtitle")}
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <Flame className="h-5 w-5 mx-auto text-orange-500 mb-1" />
            <p className="text-2xl font-bold">{totalCurrentStreak}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("totalActiveDays")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <TrendingUp className="h-5 w-5 mx-auto text-emerald-500 mb-1" />
            <p className="text-2xl font-bold">{bestStreak}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("bestStreak")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <MapPin className="h-5 w-5 mx-auto text-blue-500 mb-1" />
            <p className="text-2xl font-bold">{activeMosques}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t("activeMosques")}</p>
          </CardContent>
        </Card>
      </div>

      {/* Lantern Progress */}
      {streaks && streaks.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">{t("yourLanterns")}</CardTitle>
            <CardDescription>
              {t("lanternDescription")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-6">
              {streaks
                .filter((s) => s.current_streak > 0)
                .map((streak) => (
                  <div key={streak.id} className="text-center space-y-1">
                    <LanternVisual streak={streak.current_streak} />
                    <p className="text-xs font-medium truncate">
                      {streak.mosques?.name || t("unknownMosque")}
                    </p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">{streak.current_streak} days</p>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Streak List */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">{t("allMosqueStreaks")}</h2>
        {(!streaks || streaks.length === 0) ? (
          <Card>
            <CardContent className="p-8 text-center text-gray-500">
              <Flame className="h-8 w-8 mx-auto mb-2 text-gray-300 dark:text-gray-600" />
              <p>{t("noStreaks")}</p>
            </CardContent>
          </Card>
        ) : (
          streaks.map((streak) => {
            const stage = getLanternStage(streak.current_streak);
            return (
              <Card key={streak.id}>
                <CardContent className="p-4 flex items-center gap-4">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: `${stage.color}20`,
                    }}
                  >
                    <Flame className="h-5 w-5" style={{ color: stage.color }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">
                      {streak.mosques?.name || t("unknownMosque")}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant={streak.current_streak > 0 ? "default" : "outline"}>
                        {streak.current_streak} day streak
                      </Badge>
                      {streak.longest_streak > streak.current_streak && (
                        <span className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1">
                          <Award className="h-3 w-3" />
                          Best: {streak.longest_streak}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-medium" style={{ color: stage.color }}>
                      {stage.name}
                    </p>
                    <p className="text-[10px] text-gray-400 dark:text-gray-500">
                      Last: {new Date(streak.last_visit).toLocaleDateString()}
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
