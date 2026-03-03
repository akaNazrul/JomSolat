"use client";

import { useMemo } from "react";
import { useTheme } from "next-themes";
import { getHeatmapLevel, getHeatmapColor } from "@/lib/utils";

interface HeatmapDay {
  date: string; // YYYY-MM-DD
  count: number;
}

interface PrayerHeatmapProps {
  data: HeatmapDay[];
  year?: number;
}

const DAYS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function PrayerHeatmap({ data, year }: PrayerHeatmapProps) {
  const currentYear = year || new Date().getFullYear();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const { weeks, monthLabels } = useMemo(() => {
    const startDate = new Date(currentYear, 0, 1);
    // Adjust to start on Monday
    const startDay = startDate.getDay();
    const offset = startDay === 0 ? 6 : startDay - 1;
    startDate.setDate(startDate.getDate() - offset);

    const endDate = new Date(currentYear, 11, 31);

    const dayMap: Record<string, number> = {};
    data.forEach((d) => {
      dayMap[d.date] = d.count;
    });

    const weeks: { date: Date; count: number; dateStr: string }[][] = [];
    const monthLabels: { month: string; weekIndex: number }[] = [];
    let currentDate = new Date(startDate);
    let currentWeek: { date: Date; count: number; dateStr: string }[] = [];
    let lastMonth = -1;

    while (currentDate <= endDate || currentWeek.length > 0) {
      const dateStr = currentDate.toISOString().split("T")[0];
      const isInYear = currentDate.getFullYear() === currentYear;

      currentWeek.push({
        date: new Date(currentDate),
        count: isInYear ? (dayMap[dateStr] || 0) : 0,
        dateStr,
      });

      // Track month labels
      if (isInYear && currentDate.getMonth() !== lastMonth) {
        lastMonth = currentDate.getMonth();
        monthLabels.push({
          month: MONTHS[lastMonth],
          weekIndex: weeks.length,
        });
      }

      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
      }

      currentDate.setDate(currentDate.getDate() + 1);

      if (currentDate > endDate && currentWeek.length === 0) break;
      if (currentDate.getFullYear() > currentYear + 1) break;
    }

    if (currentWeek.length > 0) {
      weeks.push(currentWeek);
    }

    return { weeks, monthLabels };
  }, [data, currentYear]);

  const cellSize = 12;
  const cellGap = 2;
  const labelWidth = 30;
  const monthLabelHeight = 16;
  const totalWidth = labelWidth + weeks.length * (cellSize + cellGap);
  const totalHeight = monthLabelHeight + 7 * (cellSize + cellGap);

  return (
    <div className="overflow-x-auto">
      <svg
        width={totalWidth}
        height={totalHeight + 40}
        className="text-sm"
        role="img"
        aria-label={`Prayer heatmap for ${currentYear}`}
      >
        {/* Month labels */}
        {monthLabels.map((ml, i) => (
          <text
            key={i}
            x={labelWidth + ml.weekIndex * (cellSize + cellGap)}
            y={12}
            className="fill-gray-400"
            fontSize="10"
          >
            {ml.month}
          </text>
        ))}

        {/* Day labels */}
        {DAYS.map((day, i) => (
          <text
            key={i}
            x={0}
            y={monthLabelHeight + i * (cellSize + cellGap) + cellSize - 2}
            className="fill-gray-400"
            fontSize="9"
          >
            {day}
          </text>
        ))}

        {/* Cells */}
        {weeks.map((week, weekIndex) =>
          week.map((day, dayIndex) => {
            const isInYear = day.date.getFullYear() === currentYear;
            if (!isInYear) return null;

            const level = getHeatmapLevel(day.count);
            const color = getHeatmapColor(level, isDark);

            return (
              <rect
                key={`${weekIndex}-${dayIndex}`}
                x={labelWidth + weekIndex * (cellSize + cellGap)}
                y={monthLabelHeight + dayIndex * (cellSize + cellGap)}
                width={cellSize}
                height={cellSize}
                rx={2}
                fill={color}
                className="transition-all duration-150 hover:stroke-gray-600 dark:hover:stroke-gray-300 hover:stroke-1 cursor-pointer"
              >
                <title>
                  {day.dateStr}: {day.count} prayer{day.count !== 1 ? "s" : ""}
                </title>
              </rect>
            );
          })
        )}

        {/* Legend */}
        <text
          x={totalWidth - 140}
          y={totalHeight + 24}
          className="fill-gray-400"
          fontSize="10"
        >
          Less
        </text>
        {[0, 1, 2, 3, 4].map((level) => (
          <rect
            key={level}
            x={totalWidth - 110 + level * (cellSize + cellGap)}
            y={totalHeight + 14}
            width={cellSize}
            height={cellSize}
            rx={2}
            fill={getHeatmapColor(level, isDark)}
          />
        ))}
        <text
          x={totalWidth - 110 + 5 * (cellSize + cellGap)}
          y={totalHeight + 24}
          className="fill-gray-400"
          fontSize="10"
        >
          More
        </text>
      </svg>
    </div>
  );
}
