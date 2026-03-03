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

    const body = await request.json();
    const { name, lat, lng, address, state } = body;

    if (!name || !lat || !lng) {
      return NextResponse.json(
        { error: "Name and location are required" },
        { status: 400 }
      );
    }

    const { error } = await supabase.from("mosque_requests").insert({
      user_id: user.id,
      name: name.trim(),
      lat: Number(lat),
      lng: Number(lng),
      address: address?.trim() || null,
      state: state?.trim() || null,
      status: "pending",
    });

    if (error) {
      console.error("Mosque request insert error:", error);
      return NextResponse.json(
        { error: "Failed to submit request" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Mosque request submitted successfully",
    });
  } catch (error) {
    console.error("Mosque request error:", error);
    return NextResponse.json(
      { error: "Failed to submit request" },
      { status: 500 }
    );
  }
}
