"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Map, Plus, Trophy, MoreHorizontal, Flame, User, Settings, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useTranslations } from "next-intl";

export function BottomTabBar() {
  const pathname = usePathname();
  const { user, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const t = useTranslations("nav");

  const tabs = [
    { href: "/", label: t("home"), icon: Home },
    { href: "/map", label: t("map"), icon: Map },
    { href: "/log", label: t("log"), icon: Plus, isFab: true },
    { href: "/leaderboard", label: t("leaderboard"), icon: Trophy },
  ];

  const moreMenuLinks = [
    { href: "/streaks", label: t("streaks"), icon: Flame },
    { href: "/profile", label: t("profile"), icon: User },
    { href: "/settings", label: t("settings"), icon: Settings },
  ];

  // Close menu on navigation
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Don't show on auth pages
  if (pathname.startsWith("/auth")) return null;

  const isMoreActive = ["/streaks", "/profile", "/settings"].some((p) => pathname.startsWith(p));

  return (
    <>
      {/* Overlay backdrop */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/20 md:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* Slide-up menu */}
      {menuOpen && (
        <div className="fixed bottom-16 right-2 z-40 w-48 rounded-xl border border-gray-200 bg-white shadow-xl md:hidden dark:border-gray-700 dark:bg-gray-900">
          <div className="py-2">
            {moreMenuLinks.map((link) => {
              const active = pathname.startsWith(link.href);
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    "flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                      : "text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
                  )}
                >
                  <Icon className="h-5 w-5" />
                  {link.label}
                </Link>
              );
            })}
            <div className="border-t border-gray-100 mt-1 pt-1 dark:border-gray-700">
              {user ? (
                <button
                  onClick={() => {
                    signOut();
                    setMenuOpen(false);
                  }}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors w-full dark:text-red-400 dark:hover:bg-red-900/20"
                >
                  <LogOut className="h-5 w-5" />
                  {t("signOut")}
                </button>
              ) : (
                <Link
                  href="/auth/login"
                  className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50 transition-colors dark:text-emerald-400 dark:hover:bg-emerald-900/20"
                >
                  <User className="h-5 w-5" />
                  {t("signIn")}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-gray-200 bg-white/95 backdrop-blur-lg md:hidden dark:border-gray-700 dark:bg-gray-900/95">
        <div className="flex items-center justify-around h-16 px-2">
          {tabs.map((tab) => {
            const isActive = tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
            const Icon = tab.icon;

            if (tab.isFab) {
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className="flex flex-col items-center justify-center -mt-6"
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg shadow-emerald-200 hover:bg-emerald-700 transition-colors dark:shadow-emerald-900/50 dark:bg-emerald-500 dark:hover:bg-emerald-600">
                    <Icon className="h-6 w-6" />
                  </div>
                </Link>
              );
            }

            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 px-3 py-2 text-xs transition-colors",
                  isActive ? "text-emerald-600 dark:text-emerald-400" : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                )}
              >
                <Icon className={cn("h-5 w-5", isActive && "stroke-[2.5px]")} />
                <span className="font-medium">{tab.label}</span>
              </Link>
            );
          })}

          {/* More (hamburger) button */}
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className={cn(
              "flex flex-col items-center justify-center gap-1 px-3 py-2 text-xs transition-colors",
              isMoreActive || menuOpen ? "text-emerald-600 dark:text-emerald-400" : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            )}
          >
            <MoreHorizontal className={cn("h-5 w-5", (isMoreActive || menuOpen) && "stroke-[2.5px]")} />
            <span className="font-medium">{t("more")}</span>
          </button>
        </div>
      </nav>
    </>
  );
}
