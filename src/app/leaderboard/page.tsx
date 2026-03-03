"use client";

import { useState, useEffect, useRef } from "react";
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
import { distanceMeters } from "@/lib/utils";
import { Trophy, Medal, Crown, ChevronDown, Search, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";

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

interface MosqueOption {
  id: string;
  name: string;
  lat: number;
  lng: number;
  distance?: number;
}

const TIME_FILTER_VALUES: TimeFilter[] = ["all", "month", "ramadan"];

function RankIcon({ rank }: { rank: number }) {
  if (rank === 1) return <Crown className="h-5 w-5 text-yellow-500" />;
  if (rank === 2) return <Medal className="h-5 w-5 text-gray-400" />;
  if (rank === 3) return <Medal className="h-5 w-5 text-amber-600" />;
  return (
    <span className="w-5 h-5 flex items-center justify-center text-xs text-gray-500 dark:text-gray-400 font-bold">
      {rank}
    </span>
  );
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

/** Searchable mosque filter dropdown sorted by nearest first */
function MosqueFilterDropdown({
  mosques,
  value,
  onChange,
}: {
  mosques: MosqueOption[];
  value: string;
  onChange: (mosqueId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setSearch("");
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Focus search input when opened
  useEffect(() => {
    if (open && inputRef.current) {
      inputRef.current.focus();
    }
  }, [open]);

  const t = useTranslations("leaderboard");
  const selectedLabel =
    value === ""
      ? t("allMosques")
      : mosques.find((m) => m.id === value)?.name || t("allMosques");

  const filtered = mosques.filter((m) =>
    m.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div ref={dropdownRef} className="relative shrink-0">
      {/* Trigger */}
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 h-10 px-3 py-2 text-sm rounded-lg border border-gray-300 bg-white hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:hover:bg-gray-700 transition-colors max-w-[200px]"
      >
        <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown className="h-3.5 w-3.5 text-gray-400 dark:text-gray-500 shrink-0" />
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute right-0 top-full mt-1 w-72 bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700 shadow-lg z-50 overflow-hidden">
          {/* Search input */}
          <div className="p-2 border-b border-gray-100 dark:border-gray-700">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              <input
                ref={inputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("searchMosque")}
                className="w-full pl-8 pr-3 py-2 text-sm rounded-md border border-gray-200 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              />
            </div>
          </div>

          {/* Options list */}
          <div className="max-h-60 overflow-y-auto">
            {/* "Semua Masjid" option */}
            {(!search || t("allMosques").toLowerCase().includes(search.toLowerCase())) && (
              <button
                onClick={() => {
                  onChange("");
                  setOpen(false);
                  setSearch("");
                }}
                className={`w-full text-left px-3 py-2.5 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors flex items-center justify-between ${
                  value === "" ? "bg-emerald-50 text-emerald-700 font-medium dark:bg-emerald-900/30 dark:text-emerald-400" : ""
                }`}
              >
                {t("allMosques")}
                {value === "" && (
                  <span className="text-emerald-500 text-xs">✓</span>
                )}
              </button>
            )}

            {/* Mosque options sorted by distance */}
            {filtered.length > 0 ? (
              filtered.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    onChange(m.id);
                    setOpen(false);
                    setSearch("");
                  }}
                  className={`w-full text-left px-3 py-2.5 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors flex items-center justify-between gap-2 ${
                    value === m.id
                      ? "bg-emerald-50 text-emerald-700 font-medium dark:bg-emerald-900/30 dark:text-emerald-400"
                      : ""
                  }`}
                >
                  <span className="truncate">{m.name}</span>
                  <span className="text-[11px] text-gray-400 shrink-0 flex items-center gap-0.5">
                    {m.distance != null && (
                      <>
                        <MapPin className="h-3 w-3" />
                        {formatDistance(m.distance)}
                      </>
                    )}
                    {value === m.id && (
                      <span className="text-emerald-500 ml-1">✓</span>
                    )}
                  </span>
                </button>
              ))
            ) : search ? (
              <div className="px-3 py-4 text-sm text-gray-400 text-center">
                {t("noMosqueFound")}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

export default function LeaderboardPage() {
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const [mosqueFilter, setMosqueFilter] = useState<string>("");
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const { user } = useAuth();
  const supabase = createClient();
  const t = useTranslations("leaderboard");

  // Get user location for sorting mosques by distance
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setUserCoords({ lat: 3.139, lng: 101.6869 }) // Fallback: KL
    );
  }, []);

  // Fetch list of mosques with coordinates, sorted by nearest
  const { data: mosques } = useQuery({
    queryKey: ["mosques-list", userCoords?.lat, userCoords?.lng],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mosques")
        .select("id, name, lat, lng")
        .order("name");
      if (error) {
        console.error("Mosques list error:", error);
        return [];
      }
      const list = (data || []) as MosqueOption[];
      if (userCoords) {
        list.forEach((m) => {
          m.distance = distanceMeters(userCoords.lat, userCoords.lng, m.lat, m.lng);
        });
        list.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
      }
      return list;
    },
  });

  const { data: leaderboard, isLoading } = useQuery({
    queryKey: ["leaderboard", timeFilter, mosqueFilter],
    queryFn: async () => {
      // Build date filter
      let fromDate: string | null = null;
      if (timeFilter === "month") {
        const now = new Date();
        fromDate = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      } else if (timeFilter === "ramadan") {
        // Approximate Ramadhan 2026 dates (Feb 18 - Mar 19)
        // Each year shifts ~10-11 days earlier in the Gregorian calendar
        const now = new Date();
        const year = now.getFullYear();
        // Rough approximation: Ramadhan 2025 starts ~Feb 28, shifts ~11 days/year
        const ramadhanApproxStart: Record<number, [number, number]> = {
          2025: [1, 28], // Feb 28, 2025
          2026: [1, 18], // Feb 18, 2026
          2027: [1, 8],  // Feb 8, 2027
          2028: [0, 28], // Jan 28, 2028
        };
        const [month, day] = ramadhanApproxStart[year] || [1, 18];
        fromDate = new Date(year, month, day).toISOString();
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

      if (mosqueFilter) {
        query = query.eq("mosque_id", mosqueFilter);
      }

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
        // When filtering by a specific mosque, aggregate per user only
        // When showing all, aggregate per user+mosque so users can appear for each mosque
        const key = mosqueFilter ? log.user_id : `${log.user_id}-${log.mosque_id}`;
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
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Trophy className="h-6 w-6 text-yellow-500" />
            Leaderboard
          </h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm">
            {t("subtitle")}
          </p>
        </div>
        <MosqueFilterDropdown
          mosques={mosques || []}
          value={mosqueFilter}
          onChange={setMosqueFilter}
        />
      </div>

      {/* Time Filter */}
      <div className="flex gap-2">
        {TIME_FILTER_VALUES.map((value) => (
          <button
            key={value}
            onClick={() => setTimeFilter(value)}
            className={`px-3 py-1.5 text-sm rounded-full transition-colors ${
              timeFilter === value
                ? "bg-emerald-600 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
            }`}
          >
            {value === "all" ? t("allTime") : value === "month" ? t("thisMonth") : t("ramadan")}
          </button>
        ))}
      </div>

      {/* My Rank */}
      {myRank && (
        <Card className="border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-900/30">
          <CardContent className="p-4 flex items-center gap-3">
            <RankIcon rank={myRank.rank!} />
            <Avatar className="h-8 w-8">
              <AvatarImage src={myRank.avatar_url || undefined} />
              <AvatarFallback>{myRank.display_name[0]}</AvatarFallback>
            </Avatar>
            <div className="flex-1">
              <p className="text-sm font-medium">{t("you")} · {myRank.mosque_name}</p>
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
            <Trophy className="h-8 w-8 mx-auto mb-2 text-gray-300 dark:text-gray-600" />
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
                <div className="bg-gray-200 dark:bg-gray-700 rounded-t-lg mt-1 h-16 w-20 flex items-center justify-center">
                  <span className="text-lg font-bold text-gray-500 dark:text-gray-300">2</span>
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
                <div className="bg-yellow-100 dark:bg-yellow-900/30 rounded-t-lg mt-1 h-24 w-20 flex items-center justify-center">
                  <span className="text-xl font-bold text-yellow-600 dark:text-yellow-400">1</span>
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
                <div className="bg-amber-100 dark:bg-amber-900/30 rounded-t-lg mt-1 h-12 w-20 flex items-center justify-center">
                  <span className="text-lg font-bold text-amber-600 dark:text-amber-400">3</span>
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
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{entry.mosque_name}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {entry.total_rakaat}
                  </p>
                  <p className="text-[10px] text-gray-400 dark:text-gray-500">{entry.visit_count} {t("visits")}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
