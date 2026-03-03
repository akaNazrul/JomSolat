"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { Mic, Square, Loader2, BookOpen, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface SurahResult {
  surah_name: string;
  surah_number: number;
  confidence: number;
  ayah?: string;
  translation?: string;
}

type RecordingState = "idle" | "recording" | "processing";

export default function SurahIdentifier() {
  const [state, setState] = useState<RecordingState>("idle");
  const [result, setResult] = useState<SurahResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const MAX_DURATION = 30; // seconds
  const MIN_DURATION = 3;

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const startRecording = useCallback(async () => {
    try {
      setError(null);
      setResult(null);
      chunksRef.current = [];
      setDuration(0);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "audio/mp4",
      });

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }

        if (chunksRef.current.length === 0) {
          setError("No audio recorded");
          setState("idle");
          return;
        }

        const blob = new Blob(chunksRef.current, {
          type: mediaRecorder.mimeType,
        });

        setState("processing");
        await identifySurah(blob);
      };

      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(500); // Collect data every 500ms
      setState("recording");

      // Timer
      timerRef.current = setInterval(() => {
        setDuration((prev) => {
          const next = prev + 1;
          if (next >= MAX_DURATION) {
            stopRecording();
          }
          return next;
        });
      }, 1000);
    } catch {
      setError("Microphone access denied. Please allow microphone access.");
      setState("idle");
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const identifySurah = async (audioBlob: Blob) => {
    try {
      const formData = new FormData();
      formData.append("audio", audioBlob, "recording.webm");

      const response = await fetch("/api/surah/identify", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to identify surah");
      }

      const data = await response.json();
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to identify surah");
    } finally {
      setState("idle");
    }
  };

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader className="text-center">
        <BookOpen className="h-8 w-8 mx-auto text-emerald-600 mb-2" />
        <CardTitle>AI Surah Identifier</CardTitle>
        <CardDescription>
          Recite a surah and let AI identify it for you
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Recording Button */}
        <div className="flex flex-col items-center gap-4">
          {state === "idle" && (
            <button
              onClick={startRecording}
              className="w-20 h-20 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center transition-all active:scale-95 shadow-lg hover:shadow-xl"
            >
              <Mic className="h-8 w-8" />
            </button>
          )}

          {state === "recording" && (
            <>
              <button
                onClick={stopRecording}
                disabled={duration < MIN_DURATION}
                className="w-20 h-20 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-all animate-pulse shadow-lg disabled:opacity-50"
              >
                <Square className="h-6 w-6" />
              </button>
              <div className="text-center">
                <p className="text-2xl font-mono font-bold tabular-nums">
                  {duration}s
                </p>
                <p className="text-xs text-gray-500">
                  {duration < MIN_DURATION
                    ? `Record at least ${MIN_DURATION}s`
                    : "Tap to stop"}
                </p>
                {/* Audio level indicator */}
                <div className="flex items-center justify-center gap-1 mt-2">
                  {[...Array(5)].map((_, i) => (
                    <div
                      key={i}
                      className="w-1 bg-red-400 rounded-full animate-flicker"
                      style={{
                        height: `${12 + Math.random() * 16}px`,
                        animationDelay: `${i * 0.1}s`,
                      }}
                    />
                  ))}
                </div>
              </div>
            </>
          )}

          {state === "processing" && (
            <div className="flex flex-col items-center gap-3">
              <div className="w-20 h-20 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                <Loader2 className="h-8 w-8 text-emerald-600 animate-spin" />
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Identifying surah...</p>
            </div>
          )}

          {state === "idle" && !result && !error && (
            <p className="text-sm text-gray-500 dark:text-gray-400 text-center">
              Tap the microphone and recite 10-30 seconds of a surah
            </p>
          )}
        </div>

        {/* Error */}
        {error && (
          <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-lg text-sm">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {/* Result */}
        {result && (
          <div className="space-y-3 animate-in">
            <div className="text-center p-4 bg-emerald-50 dark:bg-emerald-900/20 rounded-lg">
              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                {result.surah_name}
              </p>
              <p className="text-sm text-emerald-600 dark:text-emerald-500">
                Surah #{result.surah_number}
              </p>
              <Badge
                variant={result.confidence > 70 ? "default" : "outline"}
                className="mt-2"
              >
                {Math.round(result.confidence)}% confidence
              </Badge>
            </div>

            {result.ayah && (
              <div className="p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                <p className="text-right text-lg font-arabic leading-relaxed" dir="rtl">
                  {result.ayah}
                </p>
                {result.translation && (
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 italic">
                    {result.translation}
                  </p>
                )}
              </div>
            )}

            <Button
              onClick={() => {
                setResult(null);
                setError(null);
              }}
              variant="outline"
              className="w-full"
            >
              Try Again
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
