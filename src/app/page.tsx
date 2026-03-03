"use client";

import Link from "next/link";
import { useAuth } from "@/hooks/use-auth";
import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Flame, MapPin, BookOpen, Plus, Trophy, TrendingUp, Star } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getPrayerTypeLabel, formatDate, getLanternStage } from "@/lib/utils";
import { useTranslations } from "next-intl";

function StatsGrid({ stats }: { stats: { label: string; value: string | number; icon: React.ReactNode }[] }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {stats.map((stat) => (
        <Card key={stat.label} className="p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400">
              {stat.icon}
            </div>
            <div>
              <p className="text-2xl font-bold">{stat.value}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">{stat.label}</p>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}

function RecentPrayersList() {
  const supabase = createClient();
  const { user } = useAuth();

  const { data: prayers, isLoading } = useQuery({
    queryKey: ["recent-prayers", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data } = await supabase
        .from("prayer_logs")
        .select("id, prayer_type, rakaat, logged_at, mosques(name)")
        .eq("user_id", user.id)
        .order("logged_at", { ascending: false })
        .limit(5);
      return (data || []) as unknown as Array<{
        id: string;
        prayer_type: string;
        rakaat: number;
        logged_at: string;
        mosques: { name: string } | null;
      }>;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }

  if (!prayers || prayers.length === 0) {
    return (
      <div className="text-center py-8">
        <BookOpen className="h-12 w-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
        <p className="text-gray-500 dark:text-gray-400 text-sm">No prayers logged yet</p>
        <Link href="/log">
          <Button size="sm" className="mt-3">
            <Plus className="h-4 w-4 mr-1" />
            Log Your First Prayer
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {prayers.map((prayer) => {
        const mosqueData = prayer.mosques as { name: string } | null;
        return (
          <div
            key={prayer.id}
            className="flex items-center justify-between p-3 rounded-lg bg-gray-50 hover:bg-gray-100 dark:bg-gray-800 dark:hover:bg-gray-700 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400 text-sm font-bold">
                {prayer.rakaat}
              </div>
              <div>
                <p className="text-sm font-medium">{getPrayerTypeLabel(prayer.prayer_type)}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {mosqueData ? mosqueData.name : "Home"}
                  {" · "}
                  {formatDate(prayer.logged_at)}
                </p>
              </div>
            </div>
            <Badge variant="secondary">{prayer.rakaat} rakaat</Badge>
          </div>
        );
      })}
    </div>
  );
}

export default function HomePage() {
  const { user, loading: authLoading } = useAuth();
  const supabase = createClient();
  const t = useTranslations("home");

  // Fetch user profile from database (display_name, avatar_url)
  const { data: userProfile } = useQuery({
    queryKey: ["user-profile", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase
        .from("users")
        .select("display_name, avatar_url")
        .eq("id", user.id)
        .single();
      return data as { display_name: string; avatar_url: string | null } | null;
    },
    enabled: !!user,
  });

  const { data: userStats } = useQuery({
    queryKey: ["user-stats", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const today = new Date().toISOString().split("T")[0];

      const [totalPrayers, todayPrayers, totalRakaat, streakData] = await Promise.all([
        supabase.from("prayer_logs").select("id", { count: "exact", head: true }).eq("user_id", user.id),
        supabase
          .from("prayer_logs")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .gte("logged_at", `${today}T00:00:00`)
          .lte("logged_at", `${today}T23:59:59`),
        supabase.from("prayer_logs").select("rakaat").eq("user_id", user.id),
        supabase
          .from("mosque_streaks")
          .select("current_streak")
          .eq("user_id", user.id)
          .order("current_streak", { ascending: false })
          .limit(1),
      ]);

      const totalRakaatSum = ((totalRakaat.data || []) as unknown as Array<{ rakaat: number }>).reduce(
        (sum, row) => sum + (row.rakaat || 0),
        0
      );
      const bestStreak = ((streakData.data || []) as unknown as Array<{ current_streak: number }>)?.[0]?.current_streak || 0;

      return {
        totalPrayers: totalPrayers.count || 0,
        todayPrayers: todayPrayers.count || 0,
        totalRakaat: totalRakaatSum,
        bestStreak,
      };
    },
    enabled: !!user,
  });

  // Guest landing page
  if (!authLoading && !user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 dark:from-gray-900 dark:via-gray-900 dark:to-gray-800">
        <div className="max-w-4xl mx-auto px-4 py-20 text-center">
          <div className="mb-8">
            <span className="text-7xl">🕌</span>
          </div>
          <h1 className="text-4xl md:text-6xl font-bold text-gray-900 dark:text-gray-100 mb-4">
            Jom<span className="text-emerald-600 dark:text-emerald-400">Solat</span>
          </h1>
          <p className="text-lg md:text-xl text-gray-600 dark:text-gray-300 mb-2 max-w-2xl mx-auto">
            {t("guestTagline")}
          </p>
          <p className="text-sm text-gray-400 mb-8 italic">
            {t("guestQuote")}
          </p>

          <div className="flex flex-col sm:flex-row gap-3 justify-center mb-16">
            <Link href="/auth/signup">
              <Button size="lg" className="text-base px-8">
                {t("getStarted")}
              </Button>
            </Link>
            <Link href="/auth/login">
              <Button size="lg" variant="outline" className="text-base px-8">
                {t("signIn")}
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-3xl mx-auto">
            {[
              {
                icon: <BookOpen className="h-8 w-8 text-emerald-600" />,
                title: "Log Prayers",
                desc: "Track Fardhu, Tarawih, Sunat & Tahajjud with beautiful shareable cards",
              },
              {
                icon: <MapPin className="h-8 w-8 text-emerald-600" />,
                title: "Discover Mosques",
                desc: "Interactive map showing nearby mosques with your visit history",
              },
              {
                icon: <Flame className="h-8 w-8 text-emerald-600" />,
                title: "Build Streaks",
                desc: "Per-mosque streaks with evolving lantern system — from dim candle to full moon",
              },
            ].map((feature) => (
              <Card key={feature.title} className="p-6 text-center">
                <div className="flex justify-center mb-3">{feature.icon}</div>
                <h3 className="font-semibold mb-1">{feature.title}</h3>
                <p className="text-sm text-gray-500 dark:text-gray-400">{feature.desc}</p>
              </Card>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Loading state
  if (authLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      </div>
    );
  }

  const lantern = getLanternStage(userStats?.bestStreak || 0);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 md:py-8 space-y-6">
      {/* Mobile App Header */}
      <div className="flex items-center justify-between md:hidden -mx-4 -mt-6 px-4 py-3 border-b border-gray-100 dark:border-gray-800 mb-2">
        <div className="flex items-center gap-2">
          <span className="text-2xl">🕌</span>
          <span className="text-lg font-bold text-emerald-700 dark:text-emerald-400">JomSolat</span>
        </div>
        <Link href="/profile">
          <Avatar className="h-9 w-9 cursor-pointer">
            <AvatarImage src={userProfile?.avatar_url || undefined} alt="Profile" />
            <AvatarFallback className="text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400">
              {userProfile?.display_name?.[0]?.toUpperCase() ||
                user?.email?.[0]?.toUpperCase() ||
                "U"}
            </AvatarFallback>
          </Avatar>
        </Link>
      </div>

      {/* Welcome Header */}
      <div>
        <h1 className="text-2xl font-bold">
          Assalamualaikum{user ? `, ${userProfile?.display_name || user.email?.split("@")[0] || ""}` : ""}
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {new Date().toLocaleDateString("en-MY", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
          })}
        </p>
      </div>

      {/* Stats Grid */}
      <StatsGrid
        stats={[
          { label: t("today"), value: userStats?.todayPrayers || 0, icon: <Star className="h-5 w-5" /> },
          { label: t("totalPrayers"), value: userStats?.totalPrayers || 0, icon: <BookOpen className="h-5 w-5" /> },
          { label: t("totalRakaat"), value: userStats?.totalRakaat || 0, icon: <TrendingUp className="h-5 w-5" /> },
          { label: t("bestStreak"), value: `${userStats?.bestStreak || 0}d`, icon: <Flame className="h-5 w-5" /> },
        ]}
      />

      {/* Lantern Status */}
      {lantern.level > 0 && (
        <Card className="bg-gradient-to-r from-amber-50 to-orange-50 border-amber-200 dark:from-amber-950/30 dark:to-orange-950/30 dark:border-amber-800">
          <CardContent className="p-4 flex items-center gap-4">
            <div className={`text-4xl ${lantern.level >= 4 ? "lantern-grand" : lantern.level >= 2 ? "lantern-glow" : "lantern-dim"}`}>
              {lantern.level >= 5 ? "🌕" : lantern.level >= 4 ? "🏮" : lantern.level >= 3 ? "🪔" : lantern.level >= 2 ? "🔆" : "🕯️"}
            </div>
            <div>
              <p className="font-semibold text-amber-800 dark:text-amber-300">{lantern.name}</p>
              <p className="text-sm text-amber-600 dark:text-amber-400">{lantern.description}</p>
            </div>
            <Badge variant="gold" className="ml-auto">
              {userStats?.bestStreak || 0} day streak
            </Badge>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Recent Prayers */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">{t("recentPrayers")}</CardTitle>
              <Link href="/profile" className="text-sm text-emerald-600 dark:text-emerald-400 hover:underline">
                {t("viewAll")}
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            <RecentPrayersList />
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">{t("quickActions")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Link href="/map" className="block">
              <div className="flex items-center gap-3 p-3 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/20 dark:hover:bg-blue-900/30 transition-colors">
                <MapPin className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <div>
                  <p className="text-sm font-medium text-blue-800 dark:text-blue-300">{t("exploreMosques")}</p>
                  <p className="text-xs text-blue-600 dark:text-blue-400">{t("exploreMosquesDesc")}</p>
                </div>
              </div>
            </Link>
            <Link href="/leaderboard" className="block">
              <div className="flex items-center gap-3 p-3 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/20 dark:hover:bg-amber-900/30 transition-colors">
                <Trophy className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-300">{t("leaderboard")}</p>
                  <p className="text-xs text-amber-600 dark:text-amber-400">{t("leaderboardDesc")}</p>
                </div>
              </div>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
