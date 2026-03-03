"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Map, Plus, Trophy, User, LogOut, Flame, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useTranslations } from "next-intl";

export function TopNav() {
  const pathname = usePathname();
  const { user, signOut } = useAuth();
  const t = useTranslations("nav");

  const navLinks = [
    { href: "/", label: t("home"), icon: Home },
    { href: "/map", label: t("map"), icon: Map },
    { href: "/leaderboard", label: t("leaderboard"), icon: Trophy },
    { href: "/streaks", label: t("streaks"), icon: Flame },
    { href: "/profile", label: t("profile"), icon: User },
  ];

  // Don't show on auth pages
  if (pathname.startsWith("/auth")) return null;

  return (
    <header className="sticky top-0 z-40 hidden md:block border-b border-gray-200 bg-white/95 backdrop-blur-lg dark:border-gray-700 dark:bg-gray-900/95">
        <div className="flex items-center justify-between h-16 px-6 max-w-7xl mx-auto">
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2">
              <span className="text-xl font-bold text-emerald-700 dark:text-emerald-400">{t("appName")}</span>
            </Link>

            <nav className="flex items-center gap-1">
              {navLinks.map((link) => {
                const isActive = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
                const Icon = link.icon;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={cn(
                      "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                      isActive
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                        : "text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {link.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <Link href="/log">
              <Button size="sm" className="gap-2">
                <Plus className="h-4 w-4" />
                {t("logPrayer")}
              </Button>
            </Link>

            <Link
              href="/settings"
              className={cn(
                "flex items-center justify-center h-8 w-8 rounded-lg transition-colors",
                pathname.startsWith("/settings")
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                  : "text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              )}
              title={t("settings")}
            >
              <Settings className="h-4 w-4" />
            </Link>

            {user ? (
              <div className="flex items-center gap-3">
                <Link href="/profile">
                  <Avatar className="h-8 w-8 cursor-pointer">
                    <AvatarFallback className="text-xs">
                      {user.user_metadata?.display_name?.[0]?.toUpperCase() || "U"}
                    </AvatarFallback>
                  </Avatar>
                </Link>
                <button
                  onClick={signOut}
                  className="flex items-center justify-center h-8 w-8 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-colors dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                  title={t("signOut")}
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <Link href="/auth/login">
                <Button variant="outline" size="sm">
                  {t("signIn")}
                </Button>
              </Link>
            )}
          </div>
        </div>
    </header>
  );
}
