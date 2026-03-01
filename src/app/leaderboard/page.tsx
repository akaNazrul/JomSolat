"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Trophy, Medal, Crown, ChevronDown } from "lucide-react";

type TimeFilter = "all" | "month" | "ramadan";

interface LeaderboardEntry {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  mosque_name: string;
  total_rakaat: number;
  visit_count: number;
  rank?: number;
}

const TIME_FILTERS: { value: TimeFilter; label: string }[] = [
  { value: "all", label: "Sepanjang Masa" },
  { value: "month", label: "Bulan Ini" },
  { value: "ramadan", label: "Ramadhan" },
];

function RankIcon({ rank }: { rank: number }) {
  if (rank === 1) return <Crown className="h-5 w-5 text-yellow-500" />;
  if (rank === 2) return <Medal className="h-5 w-5 text-gray-400" />;
  if (rank === 3) return <Medal className="h-5 w-5 text-amber-600" />;
  return (
    <span className="w-5 h-5 flex items-center justify-center text-xs text-gray-500 font-bold">
      {rank}
    </span>
  );
}

export default function LeaderboardPage() {
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const { user } = useAuth();
  const supabase = createClient();

  const { data: leaderboard, isLoading } = useQuery({
    queryKey: ["leaderboard", timeFilter],
    queryFn: async () => {
      // Build date filter
      let fromDate: string | null = null;
      if (timeFilter === "month") {
        const now = new Date();
        fromDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      } else if (timeFilter === "ramadan") {
        // Approximate Ramadhan dates (would need proper Islamic calendar)
        const now = new Date();
        fromDate = new Date(now.getFullYear(), 2, 1).toISOString(); // Approx March
      }

      // Try the view first, fallback to manual query
      let query = supabase
        .from("prayer_logs")
        .select(
          `
          user_id,
          mosque_id,
          rakaat,
          logged_at,
          users!inner(display_name, avatar_url),
          mosques!inner(name)
        `
        )
        .not("mosque_id", "is", null);

      if (fromDate) {
        query = query.gte("logged_at", fromDate);
      }

      const { data, error } = await query;
      if (error) {
        console.error("Leaderboard query error:", error);
        return [];
      }

      // Aggregate by user + mosque
      interface RawLog {
        user_id: string;
        mosque_id: string;
        rakaat: number;
        logged_at: string;
        users: { display_name: string; avatar_url: string | null };
        mosques: { name: string };
      }
      const aggregated: Record<string, LeaderboardEntry> = {};
      ((data || []) as unknown as RawLog[]).forEach((log) => {
        const userData = log.users;
        const mosqueData = log.mosques;
        const key = `${log.user_id}-${log.mosque_id}`;
        if (!aggregated[key]) {
          aggregated[key] = {
            user_id: log.user_id,
            display_name: userData?.display_name || "Anonymous",
            avatar_url: userData?.avatar_url || null,
            mosque_name: mosqueData?.name || "Unknown Mosque",
            total_rakaat: 0,
            visit_count: 0,
          };
        }
        aggregated[key].total_rakaat += log.rakaat || 0;
        aggregated[key].visit_count += 1;
      });

      const sorted = Object.values(aggregated)
        .sort((a, b) => b.total_rakaat - a.total_rakaat)
        .slice(0, 50)
        .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

      return sorted;
    },
  });

  const myRank = leaderboard?.find((e) => e.user_id === user?.id);

  return (
    <div className="container mx-auto px-4 py-8 max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Trophy className="h-6 w-6 text-yellow-500" />
          Leaderboard
        </h1>
        <p className="text-gray-500 text-sm">
          Top prayers ranked by total rakaat per mosque
        </p>
      </div>

      {/* Time Filter */}
      <div className="flex gap-2">
        {TIME_FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setTimeFilter(f.value)}
            className={`px-3 py-1.5 text-sm rounded-full transition-colors ${
              timeFilter === f.value
                ? "bg-emerald-600 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* My Rank */}
      {myRank && (
        <Card className="border-emerald-200 bg-emerald-50">
          <CardContent className="p-4 flex items-center gap-3">
            <RankIcon rank={myRank.rank!} />
            <Avatar className="h-8 w-8">
              <AvatarImage src={myRank.avatar_url || undefined} />
              <AvatarFallback>{myRank.display_name[0]}</AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <p className="text-sm font-medium">You · {myRank.mosque_name}</p>
            </div>
            <Badge variant="gold">{myRank.total_rakaat} rakaat</Badge>
          </CardContent>
        </Card>
      )}

      {/* Leaderboard List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : !leaderboard || leaderboard.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-gray-500">
            <Trophy className="h-8 w-8 mx-auto mb-2 text-gray-300" />
            <p>No leaderboard data yet. Be the first to log a prayer!</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {/* Top 3 Podium */}
          {leaderboard.length >= 3 && (
            <div className="flex items-end justify-center gap-4 py-6">
              {/* 2nd place */}
              <div className="text-center">
                <Avatar className="h-12 w-12 mx-auto mb-1 ring-2 ring-gray-300">
                  <AvatarImage src={leaderboard[1].avatar_url || undefined} />
                  <AvatarFallback>{leaderboard[1].display_name[0]}</AvatarFallback>
                </Avatar>
                <p className="text-xs font-medium truncate max-w-[80px]">
                  {leaderboard[1].display_name}
                </p>
                <div className="bg-gray-200 rounded-t-lg mt-1 h-16 w-20 flex items-center justify-center">
                  <span className="text-lg font-bold text-gray-500">2</span>
                </div>
              </div>
              {/* 1st place */}
              <div className="text-center">
                <Crown className="h-5 w-5 text-yellow-500 mx-auto mb-1" />
                <Avatar className="h-14 w-14 mx-auto mb-1 ring-2 ring-yellow-400">
                  <AvatarImage src={leaderboard[0].avatar_url || undefined} />
                  <AvatarFallback>{leaderboard[0].display_name[0]}</AvatarFallback>
                </Avatar>
                <p className="text-xs font-medium truncate max-w-[80px]">
                  {leaderboard[0].display_name}
                </p>
                <div className="bg-yellow-100 rounded-t-lg mt-1 h-24 w-20 flex items-center justify-center">
                  <span className="text-xl font-bold text-yellow-600">1</span>
                </div>
              </div>
              {/* 3rd place */}
              <div className="text-center">
                <Avatar className="h-12 w-12 mx-auto mb-1 ring-2 ring-amber-500">
                  <AvatarImage src={leaderboard[2].avatar_url || undefined} />
                  <AvatarFallback>{leaderboard[2].display_name[0]}</AvatarFallback>
                </Avatar>
                <p className="text-xs font-medium truncate max-w-[80px]">
                  {leaderboard[2].display_name}
                </p>
                <div className="bg-amber-100 rounded-t-lg mt-1 h-12 w-20 flex items-center justify-center">
                  <span className="text-lg font-bold text-amber-600">3</span>
                </div>
              </div>
            </div>
          )}

          {/* Rest of the list */}
          {leaderboard.slice(leaderboard.length >= 3 ? 3 : 0).map((entry) => (
            <Card
              key={`${entry.user_id}-${entry.mosque_name}`}
              className={entry.user_id === user?.id ? "border-emerald-200" : ""}
            >
              <CardContent className="p-3 flex items-center gap-3">
                <RankIcon rank={entry.rank!} />
                <Avatar className="h-8 w-8">
                  <AvatarImage src={entry.avatar_url || undefined} />
                  <AvatarFallback>{entry.display_name[0]}</AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{entry.display_name}</p>
                  <p className="text-xs text-gray-500 truncate">{entry.mosque_name}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold text-emerald-600">
                    {entry.total_rakaat}
                  </p>
                  <p className="text-[10px] text-gray-400">{entry.visit_count} visits</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
