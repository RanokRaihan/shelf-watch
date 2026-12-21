import type { Metadata } from "next";
import { Suspense } from "react";

import { ProductListContent, ProductListSkeleton } from "@/components/manage/product-list-content";

export const metadata: Metadata = {
  title: "Products | ShelfWatch",
};

export default function ProductsPage({ searchParams }: PageProps<"/manage/products">) {
  return (
    // Guarded by `requirePermission()`; reads cookies, so it sits behind Suspense (cacheComponents).
    <Suspense fallback={<ProductListSkeleton />}>
      <ProductListContent searchParams={searchParams} />
    </Suspense>
  );
}
