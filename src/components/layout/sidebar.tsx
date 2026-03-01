"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Map, Trophy, User, Flame, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/store";

const sidebarLinks = [
  { href: "/", label: "Utama", icon: Home, description: "Dashboard" },
  { href: "/map", label: "Peta", icon: Map, description: "Mosque Map" },
  { href: "/leaderboard", label: "Carta", icon: Trophy, description: "Leaderboard" },
  { href: "/profile", label: "Profil", icon: User, description: "Your Profile" },
  { href: "/streaks", label: "Streaks", icon: Flame, description: "Mosque Streaks" },
  { href: "/settings", label: "Settings", icon: Settings, description: "App Settings" },
];

export function Sidebar() {
  const pathname = usePathname();
  const { sidebarOpen } = useAppStore();

  // Don't show on auth pages or if sidebar is closed
  if (pathname.startsWith("/auth")) return null;

  return (
    <aside
      className={cn(
        "hidden lg:flex flex-col fixed left-0 top-16 bottom-0 z-30 border-r border-gray-200 bg-white transition-all duration-300",
        sidebarOpen ? "w-60" : "w-0 overflow-hidden"
      )}
    >
      <div className="flex flex-col gap-1 p-3 flex-1">
        {sidebarLinks.map((link) => {
          const isActive = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                isActive
                  ? "bg-emerald-50 text-emerald-700"
                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
              )}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span>{link.label}</span>
            </Link>
          );
        })}
      </div>

      <div className="p-4 border-t border-gray-200">
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <span className="text-base">🕌</span>
          <span>JomSolat v1.0</span>
        </div>
      </div>
    </aside>
  );
}
