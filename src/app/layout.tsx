import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";
import { TopNav } from "@/components/layout/top-nav";
import { Sidebar } from "@/components/layout/sidebar";
import { BottomTabBar } from "@/components/layout/bottom-tab-bar";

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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Providers>
          <TopNav />
          <Sidebar />
          <main className="min-h-screen pb-20 md:pb-0">
            {children}
          </main>
          <BottomTabBar />
        </Providers>
      </body>
    </html>
  );
}
