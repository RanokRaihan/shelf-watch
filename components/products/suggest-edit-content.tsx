import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProductSummary } from "@/components/scan/product-summary";
import { SuggestEditForm } from "@/components/products/suggest-edit-form";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth/session";
import { isValidGtin14 } from "@/lib/barcode/gtin";
import { getStoreProductForEdit } from "@/lib/products/store-products";
import { cn } from "@/lib/utils";

// `/products/[gtin]/suggest`: anyone in the store can suggest a fix. Render inside Suspense.
export async function SuggestEditContent({ params }: { params: Promise<{ gtin: string }> }) {
  const { gtin } = await params;
  const { user } = await requireSession();
  if (!isValidGtin14(gtin)) notFound();
  const product = await getStoreProductForEdit(user.storeId, gtin);
  if (!product) notFound();

  return (
    <>
      <Link
        href="/scan"
        className={cn(buttonVariants({ variant: "ghost" }), "-ml-3 h-12 self-start gap-2 px-3 text-base")}
      >
        <ArrowLeft aria-hidden="true" className="size-5" />
        Scan
      </Link>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Suggest a fix</CardTitle>
          <CardDescription className="text-base">
            A manager or moderator checks it before anything changes.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ProductSummary
            name={product.name}
            brand={product.brand}
            size={product.size}
            imageUrl={product.imageUrl}
            barcodeValue={product.barcodeValue}
          />
          <SuggestEditForm gtin={gtin} currentName={product.name} />
        </CardContent>
      </Card>
    </>
  );
}

export function SuggestEditSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <div className="h-12 w-24 animate-pulse rounded-lg bg-muted" />
      <div className="h-96 w-full animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
