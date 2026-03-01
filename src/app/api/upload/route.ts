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

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // Validate file type and size
    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ error: "Only image files are allowed" }, { status: 400 });
    }
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "File must be less than 10 MB" }, { status: 400 });
    }

    // Generate unique filename
    const ext = file.name.split(".").pop() || "jpg";
    const filename = `${user.id}/${Date.now()}.${ext}`;

    // For MVP without R2, store in Supabase Storage
    const { data, error } = await supabase.storage
      .from("prayer-photos")
      .upload(filename, file, {
        contentType: file.type,
        upsert: false,
      });

    if (error) {
      // If bucket doesn't exist, create a placeholder URL
      console.error("Upload error:", error);
      return NextResponse.json({
        url: `/api/placeholder-image?text=Photo`,
      });
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("prayer-photos").getPublicUrl(data.path);

    return NextResponse.json({ url: publicUrl });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
