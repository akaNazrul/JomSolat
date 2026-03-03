import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { user_id, mosque_id } = await request.json();

    if (user_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const today = new Date().toISOString().split("T")[0];

    // Get existing streak
    const { data: rawExisting } = await supabase
      .from("mosque_streaks")
      .select("id, current_streak, longest_streak, last_visit")
      .eq("user_id", user_id)
      .eq("mosque_id", mosque_id)
      .maybeSingle();

    const existing = rawExisting as { id: string; current_streak: number; longest_streak: number; last_visit: string } | null;

    if (existing) {
      // Normalize both dates to YYYY-MM-DD strings for timezone-safe comparison
      const lastVisitDate = existing.last_visit.split("T")[0];
      const diffDays = Math.floor(
        (new Date(today).getTime() - new Date(lastVisitDate).getTime()) / (1000 * 60 * 60 * 24)
      );

      if (diffDays === 0) {
        // Same day, no streak update
        return NextResponse.json({ streak: existing });
      }

      let newStreak: number;
      if (diffDays === 1) {
        // Consecutive day - increment streak
        newStreak = existing.current_streak + 1;
      } else {
        // Streak broken - reset to 1
        newStreak = 1;
      }

      const longestStreak = Math.max(newStreak, existing.longest_streak);

      const { data: updated, error } = await supabase
        .from("mosque_streaks")
        .update({
          current_streak: newStreak,
          longest_streak: longestStreak,
          last_visit: today,
        })
        .eq("user_id", user_id)
        .eq("mosque_id", mosque_id)
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({ streak: updated });
    } else {
      // First visit to this mosque
      const { data: created, error } = await supabase
        .from("mosque_streaks")
        .insert({
          user_id,
          mosque_id,
          current_streak: 1,
          longest_streak: 1,
          last_visit: today,
        })
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({ streak: created });
    }
  } catch (error) {
    console.error("Streak update error:", error);
    return NextResponse.json({ error: "Failed to update streak" }, { status: 500 });
  }
}
