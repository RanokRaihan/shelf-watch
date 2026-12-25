import type { Metadata } from "next";
import { Suspense } from "react";

import { ProductEditContent, ProductEditSkeleton } from "@/components/manage/product-edit-content";

export const metadata: Metadata = {
  title: "Edit product | ShelfWatch",
};

export default function ProductEditPage({
  params,
  searchParams,
}: PageProps<"/manage/products/[gtin]">) {
  return (
    // Guarded by `requirePermission()`; reads cookies and params, so it sits behind Suspense (cacheComponents).
    <Suspense fallback={<ProductEditSkeleton />}>
      <ProductEditContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
