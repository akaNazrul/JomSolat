import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const audioFile = formData.get("audio") as File | null;

    if (!audioFile) {
      return NextResponse.json({ error: "No audio provided" }, { status: 400 });
    }

    // Attempt Tarteel AI first
    const tarteelApiKey = process.env.TARTEEL_API_KEY;
    if (tarteelApiKey) {
      try {
        const tarteelFormData = new FormData();
        tarteelFormData.append("file", audioFile);

        const response = await fetch("https://qul.tarteel.ai/api/v1/recognize", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tarteelApiKey}`,
          },
          body: tarteelFormData,
        });

        if (response.ok) {
          const result = await response.json();
          return NextResponse.json({
            surah_name: result.surah_name || "Unknown",
            surah_name_arabic: result.surah_name_arabic || "",
            surah_number: result.surah_number || 0,
            ayah_range: result.ayah_range || "Unknown",
            confidence: result.confidence || 0,
          });
        }
      } catch (error) {
        console.error("Tarteel AI error:", error);
        // Fall through to fallback
      }
    }

    // Fallback: HuggingFace Whisper
    try {
      const hfToken = process.env.HUGGINGFACE_API_TOKEN;
      const audioBytes = await audioFile.arrayBuffer();

      const response = await fetch(
        "https://api-inference.huggingface.co/models/openai/whisper-large-v3",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${hfToken || ""}`,
            "Content-Type": audioFile.type || "audio/webm",
          },
          body: audioBytes,
        }
      );

      if (response.ok) {
        const result = await response.json();
        const transcription = result.text || "";

        // Basic Surah matching from transcription
        const surahMatch = matchSurahFromText(transcription);
        return NextResponse.json({
          surah_name: surahMatch.name,
          surah_name_arabic: surahMatch.arabic,
          surah_number: surahMatch.number,
          ayah_range: "Estimated",
          confidence: surahMatch.confidence,
          transcription,
        });
      }
    } catch (error) {
      console.error("HuggingFace Whisper error:", error);
    }

    return NextResponse.json(
      {
        surah_name: "Could not identify",
        surah_name_arabic: "",
        surah_number: 0,
        ayah_range: "",
        confidence: 0,
        error: "Could not identify the Surah — tap to try again",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Surah identification error:", error);
    return NextResponse.json({ error: "Failed to process audio" }, { status: 500 });
  }
}

// Basic Surah matching helper
function matchSurahFromText(text: string): {
  name: string;
  arabic: string;
  number: number;
  confidence: number;
} {
  const commonSurahs = [
    { name: "Al-Fatihah", arabic: "الفاتحة", number: 1, keywords: ["fatihah", "fatiha", "alhamdu", "al-hamd"] },
    { name: "Al-Baqarah", arabic: "البقرة", number: 2, keywords: ["baqarah", "baqara"] },
    { name: "Al-Ikhlas", arabic: "الإخلاص", number: 112, keywords: ["ikhlas", "qul huwa", "ahad"] },
    { name: "Al-Falaq", arabic: "الفلق", number: 113, keywords: ["falaq", "qul a'udhu bi rabb al-falaq"] },
    { name: "An-Nas", arabic: "الناس", number: 114, keywords: ["nas", "qul a'udhu bi rabb an-nas"] },
    { name: "Al-Kafirun", arabic: "الكافرون", number: 109, keywords: ["kafirun", "kafiroon", "qul ya ayyuha"] },
    { name: "Al-Asr", arabic: "العصر", number: 103, keywords: ["asr", "wal asr", "innal insana"] },
    { name: "Al-Fil", arabic: "الفيل", number: 105, keywords: ["fil", "alam tara"] },
    { name: "Al-Kauthar", arabic: "الكوثر", number: 108, keywords: ["kauthar", "kawthar", "inna a'taynaka"] },
    { name: "Yasin", arabic: "يس", number: 36, keywords: ["yasin", "ya sin"] },
    { name: "Al-Mulk", arabic: "الملك", number: 67, keywords: ["mulk", "tabaraka"] },
    { name: "Ar-Rahman", arabic: "الرحمن", number: 55, keywords: ["rahman", "ar-rahman"] },
    { name: "Al-Waqiah", arabic: "الواقعة", number: 56, keywords: ["waqiah", "waqi'ah"] },
    { name: "Al-Kahf", arabic: "الكهف", number: 18, keywords: ["kahf", "kahfi"] },
  ];

  const lowerText = text.toLowerCase();

  for (const surah of commonSurahs) {
    for (const keyword of surah.keywords) {
      // Use word-boundary regex to avoid substring false positives
      // e.g. "nas" should not match "insana" or "nasib"
      const regex = new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      if (regex.test(lowerText)) {
        return {
          name: surah.name,
          arabic: surah.arabic,
          number: surah.number,
          confidence: 75,
        };
      }
    }
  }

  return {
    name: "Could not identify",
    arabic: "",
    number: 0,
    confidence: 0,
  };
}
