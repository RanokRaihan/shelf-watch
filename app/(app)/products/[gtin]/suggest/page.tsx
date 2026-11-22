import type { Metadata } from "next";
import { Suspense } from "react";

import { AppMain } from "@/components/layout/app-main";
import { SuggestEditContent, SuggestEditSkeleton } from "@/components/products/suggest-edit-content";

export const metadata: Metadata = {
  title: "Suggest a fix | ShelfWatch",
};

export default function SuggestEditPage({ params }: PageProps<"/products/[gtin]/suggest">) {
  return (
    // Guarded by `requireSession()`; reads cookies and params, so it sits behind Suspense (cacheComponents).
    <AppMain>
      <Suspense fallback={<SuggestEditSkeleton />}>
        <SuggestEditContent params={params} />
      </Suspense>
    </AppMain>
  );
}
