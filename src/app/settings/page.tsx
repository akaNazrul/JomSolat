"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { createClient } from "@/lib/supabase/client";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  User,
  Camera,
  Lock,
  Sun,
  Moon,
  Globe,
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";
import { toast } from "sonner";

export default function SettingsPage() {
  const { user, loading: authLoading } = useAuth();
  const supabase = createClient();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const t = useTranslations("settings");

  // Profile form state
  const [displayName, setDisplayName] = useState("");
  const [nameLoaded, setNameLoaded] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Fetch user profile
  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase
        .from("users")
        .select("*")
        .eq("id", user.id)
        .single();
      const result = data as {
        id: string;
        display_name: string;
        avatar_url: string | null;
        created_at: string;
      } | null;
      if (result && !nameLoaded) {
        setDisplayName(result.display_name || "");
        setNameLoaded(true);
      }
      return result;
    },
    enabled: !!user,
  });

  // Update display name
  const updateName = useMutation({
    mutationFn: async (name: string) => {
      if (!user) throw new Error("Not authenticated");
      const trimmed = name.trim();
      if (!trimmed) throw new Error("Display name cannot be empty");
      const { error } = await supabase
        .from("users")
        .update({ display_name: trimmed })
        .eq("id", user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Display name updated");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to update display name");
    },
  });

  // Upload avatar
  const uploadAvatar = useMutation({
    mutationFn: async (file: File) => {
      if (!user) throw new Error("Not authenticated");
      if (!file.type.startsWith("image/")) throw new Error("Only image files are allowed");
      if (file.size > 5 * 1024 * 1024) throw new Error("Image must be less than 5 MB");

      const ext = file.name.split(".").pop() || "jpg";
      const filename = `avatars/${user.id}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("prayer-photos")
        .upload(filename, file, { contentType: file.type, upsert: true });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from("prayer-photos").getPublicUrl(filename);

      const { error: updateError } = await supabase
        .from("users")
        .update({ avatar_url: publicUrl })
        .eq("id", user.id);

      if (updateError) throw updateError;

      return publicUrl;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Profile picture updated");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to upload profile picture");
    },
  });

  // Change password
  const changePassword = useMutation({
    mutationFn: async () => {
      if (!user || !user.email) throw new Error("Not authenticated");
      if (!currentPassword) throw new Error("Current password is required");
      if (newPassword.length < 6) throw new Error("New password must be at least 6 characters");
      if (newPassword !== confirmPassword) throw new Error("Passwords do not match");

      // Verify current password by attempting sign-in
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });
      if (signInError) throw new Error("Current password is incorrect");

      // Update to new password
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateError) throw updateError;
    },
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password changed successfully");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to change password");
    },
  });

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadAvatar.mutate(file);
  };

  // Language switching
  const handleLanguageChange = (locale: string) => {
    document.cookie = `NEXT_LOCALE=${locale};path=/;max-age=31536000`;
    // Also persist to Supabase if user is logged in
    if (user) {
      supabase.from("users").update({ locale }).eq("id", user.id).then();
    }
    router.refresh();
  };

  // Theme switching with Supabase sync
  const handleThemeChange = (newTheme: "light" | "dark") => {
    setTheme(newTheme);
    if (user) {
      supabase.from("users").update({ theme: newTheme }).eq("id", user.id).then();
    }
  };

  // Detect current locale from cookie
  const currentLocale =
    typeof document !== "undefined"
      ? (document.cookie.match(/NEXT_LOCALE=(\w+)/)?.[1] || "ms")
      : "ms";

  if (authLoading || profileLoading) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-2xl space-y-6">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <User className="h-12 w-12 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
        <h2 className="text-xl font-semibold mb-2">{t("signInRequired")}</h2>
        <p className="text-gray-500 dark:text-gray-400">{t("managePreferences")}</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-6 md:py-8 max-w-2xl space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Link
          href="/profile"
          className="flex items-center justify-center h-9 w-9 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
      </div>

      {/* Profile Section */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("profile")}</CardTitle>
          <CardDescription>{t("profileDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Avatar */}
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar className="h-20 w-20">
                <AvatarImage src={profile?.avatar_url || undefined} />
                <AvatarFallback className="text-xl">
                  {(profile?.display_name || user.email || "U")[0].toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadAvatar.isPending}
                className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md hover:bg-emerald-700 transition-colors disabled:opacity-50"
              >
                <Camera className="h-4 w-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileSelect}
              />
            </div>
            <div>
              <p className="font-medium">{profile?.display_name || t("user")}</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">{user.email}</p>
              {uploadAvatar.isPending && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">{t("uploading")}</p>
              )}
            </div>
          </div>

          {/* Display Name */}
          <div className="space-y-2">
            <Label htmlFor="displayName">{t("displayName")}</Label>
            <div className="flex gap-2">
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={t("enterDisplayName")}
              />
              <Button
                onClick={() => updateName.mutate(displayName)}
                disabled={
                  updateName.isPending ||
                  displayName.trim() === (profile?.display_name || "")
                }
                size="sm"
                className="shrink-0"
              >
                {updateName.isPending ? t("saving") : t("save")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Security Section */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Lock className="h-5 w-5" />
            {t("security")}
          </CardTitle>
          <CardDescription>{t("securityDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="currentPassword">{t("currentPassword")}</Label>
            <div className="relative">
              <Input
                id="currentPassword"
                type={showCurrentPassword ? "text" : "password"}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={t("enterCurrentPassword")}
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              >
                {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="newPassword">{t("newPassword")}</Label>
            <div className="relative">
              <Input
                id="newPassword"
                type={showNewPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t("enterNewPassword")}
              />
              <button
                type="button"
                onClick={() => setShowNewPassword(!showNewPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              >
                {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword">{t("confirmPassword")}</Label>
            <Input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t("confirmNewPassword")}
            />
          </div>

          <Button
            onClick={() => changePassword.mutate()}
            disabled={changePassword.isPending || !currentPassword || !newPassword || !confirmPassword}
            className="w-full"
          >
            {changePassword.isPending ? t("changingPassword") : t("changePassword")}
          </Button>
        </CardContent>
      </Card>

      {/* Appearance Section — Dark Mode Toggle */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Sun className="h-5 w-5" />
            {t("appearance")}
          </CardTitle>
          <CardDescription>{t("appearanceDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between py-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-800">
                <Moon className="h-5 w-5 text-gray-600 dark:text-gray-300" />
              </div>
              <div>
                <p className="text-sm font-medium">{t("darkMode")}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">{t("darkModeDesc")}</p>
              </div>
            </div>
            <button
              onClick={() => handleThemeChange(theme === "dark" ? "light" : "dark")}
              className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 ${
                theme === "dark" ? "bg-emerald-600" : "bg-gray-300"
              }`}
              role="switch"
              aria-checked={theme === "dark"}
              aria-label={t("darkMode")}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  theme === "dark" ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>
        </CardContent>
      </Card>

      {/* Language Section */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Globe className="h-5 w-5" />
            {t("language")}
          </CardTitle>
          <CardDescription>{t("languageDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-2">
            <button
              onClick={() => handleLanguageChange("ms")}
              className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                currentLocale === "ms"
                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 dark:border-emerald-600"
                  : "border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-lg">🇲🇾</span>
                <span className="text-sm font-medium">{t("malay")}</span>
              </div>
              {currentLocale === "ms" && (
                <span className="text-emerald-600 dark:text-emerald-400 text-sm">✓</span>
              )}
            </button>
            <button
              onClick={() => handleLanguageChange("en")}
              className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                currentLocale === "en"
                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-900/30 dark:border-emerald-600"
                  : "border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-lg">🇬🇧</span>
                <span className="text-sm font-medium">{t("english")}</span>
              </div>
              {currentLocale === "en" && (
                <span className="text-emerald-600 dark:text-emerald-400 text-sm">✓</span>
              )}
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
