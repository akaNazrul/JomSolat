import { NextRequest, NextResponse } from "next/server";
import satori, { type SatoriNode } from "satori";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    // Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { prayer_type, rakaat, mosque_name, logged_at, display_name, photo_url, custom_prayer_type } = body;

    const date = new Date(logged_at);
    const dateStr = date.toLocaleDateString("en-MY", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const timeStr = date.toLocaleTimeString("en-MY", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });

    const prayerLabels: Record<string, string> = {
      fardhu: "Fardhu",
      tarawih: "Tarawih",
      sunat: "Sunat",
      tahajjud: "Tahajjud",
      other: custom_prayer_type || "Other",
    };

    const prayerEmoji: Record<string, string> = {
      fardhu: "🕌",
      tarawih: "🌙",
      sunat: "☀️",
      tahajjud: "🌟",
      other: "🤲",
    };

    // Generate card using Satori (HTML/CSS -> SVG)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const svg = await satori(
      ({
        type: "div",
        props: {
          style: {
            width: "1080px",
            height: "1920px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "80px",
            background: photo_url
              ? `linear-gradient(rgba(0,0,0,0.5), rgba(0,0,0,0.7)), url(${photo_url})`
              : "linear-gradient(135deg, #059669 0%, #047857 50%, #065f46 100%)",
            backgroundSize: "cover",
            backgroundPosition: "center",
            color: "white",
            fontFamily: "sans-serif",
          },
          children: [
            // Header
            {
              type: "div",
              props: {
                style: { display: "flex", alignItems: "center", gap: "16px" },
                children: [
                  {
                    type: "span",
                    props: {
                      style: { fontSize: "48px" },
                      children: "🕌",
                    },
                  },
                  {
                    type: "span",
                    props: {
                      style: {
                        fontSize: "36px",
                        fontWeight: "bold",
                        opacity: "0.9",
                      },
                      children: "JomSolat",
                    },
                  },
                ],
              },
            },
            // Main Content
            {
              type: "div",
              props: {
                style: {
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  gap: "32px",
                },
                children: [
                  {
                    type: "span",
                    props: {
                      style: { fontSize: "120px" },
                      children: prayerEmoji[prayer_type] || "🕌",
                    },
                  },
                  {
                    type: "div",
                    props: {
                      style: {
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: "16px",
                      },
                      children: [
                        {
                          type: "span",
                          props: {
                            style: {
                              fontSize: "64px",
                              fontWeight: "bold",
                            },
                            children: `${rakaat} Rakaat`,
                          },
                        },
                        {
                          type: "span",
                          props: {
                            style: {
                              fontSize: "42px",
                              opacity: "0.9",
                              fontWeight: "600",
                            },
                            children: prayerLabels[prayer_type] || prayer_type,
                          },
                        },
                      ],
                    },
                  },
                  {
                    type: "div",
                    props: {
                      style: {
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        fontSize: "32px",
                        opacity: "0.8",
                      },
                      children: [
                        { type: "span", props: { children: "📍" } },
                        { type: "span", props: { children: mosque_name || "Home" } },
                      ],
                    },
                  },
                ],
              },
            },
            // Footer
            {
              type: "div",
              props: {
                style: {
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-end",
                  opacity: "0.8",
                },
                children: [
                  {
                    type: "div",
                    props: {
                      style: {
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                      },
                      children: [
                        {
                          type: "span",
                          props: {
                            style: { fontSize: "28px", fontWeight: "600" },
                            children: display_name || "Muslim",
                          },
                        },
                        {
                          type: "span",
                          props: {
                            style: { fontSize: "24px" },
                            children: `${dateStr} · ${timeStr}`,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      } as any) as React.ReactNode,
      {
        width: 1080,
        height: 1920,
        fonts: [],
      }
    );

    // Convert SVG to a response 
    // Note: In production, you'd use @resvg/resvg-js to convert SVG to PNG
    // For now, return SVG as image
    return new NextResponse(svg, {
      headers: {
        "Content-Type": "image/svg+xml",
        "Cache-Control": "public, max-age=31536000",
      },
    });
  } catch (error) {
    console.error("Card generation error:", error);
    return NextResponse.json({ error: "Failed to generate card" }, { status: 500 });
  }
}
