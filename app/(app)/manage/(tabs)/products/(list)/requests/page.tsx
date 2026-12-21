import type { Metadata } from "next";
import { Suspense } from "react";

import { RequestsContent, RequestsSkeleton } from "@/components/manage/requests-content";

export const metadata: Metadata = {
  title: "Requests | ShelfWatch",
};

export default function RequestsPage() {
  return (
    // Guarded by `requirePermission()`; reads cookies, so it sits behind Suspense (cacheComponents).
    <Suspense fallback={<RequestsSkeleton />}>
      <RequestsContent />
    </Suspense>
  );
}
