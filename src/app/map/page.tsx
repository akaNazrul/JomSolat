"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

const MosqueMapClient = dynamic(
  () => import("@/components/map/mosque-map-client"),
  {
    ssr: false,
    loading: () => (
      <div className="h-[calc(100vh-8rem)] md:h-[calc(100vh-4rem)] flex items-center justify-center">
        <Skeleton className="w-full h-full rounded-lg" />
      </div>
    ),
  }
);

export default function MapPage() {
  return <MosqueMapClient />;
}
