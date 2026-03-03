import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "@/env"; // Validate environment variables at startup
import { Providers } from "@/components/providers";
import { TopNav } from "@/components/layout/top-nav";
import { BottomTabBar } from "@/components/layout/bottom-tab-bar";
import { getLocale, getMessages, getTimeZone } from "next-intl/server";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "JomSolat — Muslim Prayer & Mosque Tracker",
  description:
    "Track your daily prayers, discover mosques, build streaks, and share your ibadah journey with the community.",
  openGraph: {
    title: "JomSolat — Muslim Prayer & Mosque Tracker",
    description:
      "Track your daily prayers, discover mosques, build streaks, and share your ibadah journey.",
    type: "website",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();
  const timeZone = await getTimeZone();

  return (
    <html lang={locale} suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Providers locale={locale} messages={messages} timeZone={timeZone}>
          <TopNav />
          <main className="min-h-screen pb-20 md:pb-0">
            {children}
          </main>
          <BottomTabBar />
        </Providers>
      </body>
    </html>
  );
}
