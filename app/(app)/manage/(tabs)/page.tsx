import type { Metadata } from "next";
import { Suspense } from "react";

import { OverviewContent, OverviewSkeleton } from "@/components/manage/overview-content";

export const metadata: Metadata = {
  title: "Manage | ShelfWatch",
};

export default function ManagePage({ searchParams }: PageProps<"/manage">) {
  return (
    // Guarded by `requirePermission()`; reads cookies and the time, so it sits behind Suspense (cacheComponents).
    <Suspense fallback={<OverviewSkeleton />}>
      <OverviewContent searchParams={searchParams} />
    </Suspense>
  );
}
