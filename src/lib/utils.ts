import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date): string {
  return new Intl.DateTimeFormat("en-MY", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(date));
}

export function formatTime(date: string | Date): string {
  return new Intl.DateTimeFormat("en-MY", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(date));
}

export function getPrayerTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    fardhu: "Fardhu",
    tarawih: "Tarawih",
    sunat: "Sunat",
    tahajjud: "Tahajjud",
  };
  return labels[type] || type;
}

export function getLanternStage(streak: number): {
  name: string;
  level: number;
  description: string;
  color: string;
} {
  if (streak >= 30) return { name: "Full Moon Beacon", level: 5, description: "Rare achievement — full moon motif", color: "#f59e0b" };
  if (streak >= 15) return { name: "Grand Mosque Lamp", level: 4, description: "Elaborate overhead lamp, bright radiant glow", color: "#eab308" };
  if (streak >= 8) return { name: "Ornate Lantern", level: 3, description: "Decorative Islamic lantern", color: "#f97316" };
  if (streak >= 4) return { name: "Glowing Lantern", level: 2, description: "Warm lit lantern with soft halo", color: "#fb923c" };
  if (streak >= 1) return { name: "Dim Candle", level: 1, description: "Small, flickering candle", color: "#fdba74" };
  return { name: "No Streak", level: 0, description: "Visit a mosque to start your streak", color: "#9ca3af" };
}

export function getHeatmapLevel(prayerCount: number): number {
  if (prayerCount === 0) return 0;
  if (prayerCount <= 2) return 1;
  if (prayerCount <= 4) return 2;
  if (prayerCount === 5) return 3;
  return 4; // 5+ bonus
}

export function getHeatmapColor(level: number): string {
  const colors: Record<number, string> = {
    0: "#e5e7eb", // light grey
    1: "#bfdbfe", // pale blue
    2: "#60a5fa", // medium blue
    3: "#2563eb", // deep blue
    4: "#f59e0b", // gold highlight
  };
  return colors[level] || colors[0];
}

export function getDaysInYear(year: number): Date[] {
  const days: Date[] = [];
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);
  const current = new Date(start);
  while (current <= end) {
    days.push(new Date(current));
    current.setDate(current.getDate() + 1);
  }
  return days;
}

export function isSameDay(d1: Date, d2: Date): boolean {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}
