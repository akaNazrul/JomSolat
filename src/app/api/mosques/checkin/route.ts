import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Haversine distance between two lat/lng points in meters.
 */
function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const CHECKIN_RADIUS_M = 50;

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const {
      mosque_osm_id,
      mosque_name,
      mosque_lat,
      mosque_lng,
      user_lat,
      user_lng,
      prayer_type,
      rakaat,
    } = body;

    // Validate required fields
    if (!mosque_osm_id || !mosque_name || !mosque_lat || !mosque_lng) {
      return NextResponse.json(
        { error: "Missing mosque data" },
        { status: 400 }
      );
    }
    if (!user_lat || !user_lng) {
      return NextResponse.json(
        { error: "Missing user location" },
        { status: 400 }
      );
    }
    if (!prayer_type || !rakaat) {
      return NextResponse.json(
        { error: "Prayer type and rakaat are required" },
        { status: 400 }
      );
    }

    // ── Server-side proximity check (50m) ──────────────────────────────────
    const distance = distanceMeters(
      Number(user_lat),
      Number(user_lng),
      Number(mosque_lat),
      Number(mosque_lng)
    );

    if (distance > CHECKIN_RADIUS_M) {
      return NextResponse.json(
        {
          error: `Too far from mosque (${Math.round(distance)}m). Must be within ${CHECKIN_RADIUS_M}m to check in.`,
        },
        { status: 403 }
      );
    }

    // ── Upsert mosque into DB ──────────────────────────────────────────────
    const { data: mosqueData, error: mosqueError } = await supabase
      .from("mosques")
      .upsert(
        {
          osm_id: mosque_osm_id,
          name: mosque_name,
          lat: Number(mosque_lat),
          lng: Number(mosque_lng),
        },
        { onConflict: "osm_id" }
      )
      .select("id")
      .single();

    if (mosqueError || !mosqueData) {
      console.error("Mosque upsert error:", mosqueError);
      return NextResponse.json(
        { error: "Failed to save mosque" },
        { status: 500 }
      );
    }

    const mosqueId = mosqueData.id;

    // ── Insert prayer log ──────────────────────────────────────────────────
    const { error: logError } = await supabase.from("prayer_logs").insert({
      user_id: user.id,
      mosque_id: mosqueId,
      prayer_type,
      rakaat: Number(rakaat),
      logged_at: new Date().toISOString(),
    });

    if (logError) {
      console.error("Prayer log insert error:", logError);
      return NextResponse.json(
        { error: "Failed to log prayer" },
        { status: 500 }
      );
    }

    // ── Update streak ──────────────────────────────────────────────────────
    try {
      const today = new Date().toISOString().split("T")[0];

      const { data: rawExisting } = await supabase
        .from("mosque_streaks")
        .select("id, current_streak, longest_streak, last_visit")
        .eq("user_id", user.id)
        .eq("mosque_id", mosqueId)
        .maybeSingle();

      const existing = rawExisting as {
        id: string;
        current_streak: number;
        longest_streak: number;
        last_visit: string;
      } | null;

      if (existing) {
        const lastVisitDate = existing.last_visit.split("T")[0];
        const diffDays = Math.floor(
          (new Date(today).getTime() - new Date(lastVisitDate).getTime()) /
            (1000 * 60 * 60 * 24)
        );

        if (diffDays > 0) {
          const newStreak = diffDays === 1 ? existing.current_streak + 1 : 1;
          const longestStreak = Math.max(newStreak, existing.longest_streak);

          await supabase
            .from("mosque_streaks")
            .update({
              current_streak: newStreak,
              longest_streak: longestStreak,
              last_visit: today,
            })
            .eq("user_id", user.id)
            .eq("mosque_id", mosqueId);
        }
      } else {
        await supabase.from("mosque_streaks").insert({
          user_id: user.id,
          mosque_id: mosqueId,
          current_streak: 1,
          longest_streak: 1,
          last_visit: today,
        });
      }
    } catch (streakErr) {
      // Non-critical — log but don't fail the check-in
      console.warn("Streak update failed:", streakErr);
    }

    return NextResponse.json({
      success: true,
      message: "Checked in successfully",
      mosque_id: mosqueId,
    });
  } catch (error) {
    console.error("Check-in error:", error);
    return NextResponse.json(
      { error: "Failed to check in" },
      { status: 500 }
    );
  }
}
