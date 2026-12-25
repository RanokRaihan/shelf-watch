import { ArrowLeft, MessageSquare } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProductEditForm } from "@/components/manage/product-edit-form";
import { ProductImagePreview } from "@/components/scan/product-image-preview";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/session";
import { isValidGtin14 } from "@/lib/barcode/gtin";
import { getPendingEditRequest } from "@/lib/products/edit-requests";
import { getStoreProductForEdit } from "@/lib/products/store-products";
import { cn } from "@/lib/utils";

type ProductEditContentProps = {
  params: Promise<{ gtin: string }>;
  searchParams: Promise<{ request?: string | string[]; from?: string | string[] }>;
};

// `/manage/products/[gtin]`: the store's own details for a product. `?request=` prefills and approves a
// colleague's suggestion; `?from=scan` sends Back to the scanner. Render inside Suspense.
export async function ProductEditContent({
  params,
  searchParams,
}: ProductEditContentProps) {
  const { gtin } = await params;
  const { request, from } = await searchParams;
  const requestId = typeof request === "string" ? request : undefined;
  const fromScan = from === "scan";
  const query = requestId ? `?request=${encodeURIComponent(requestId)}` : fromScan ? "?from=scan" : "";
  const next = `/manage/products/${gtin}${query}`;
  const { user } = await requirePermission("products.edit", { next });

  if (!isValidGtin14(gtin)) notFound();
  const product = await getStoreProductForEdit(user.storeId, gtin);
  if (!product) notFound();
  const editRequest = requestId
    ? await getPendingEditRequest(user.storeId, gtin, requestId)
    : null;

  const back = editRequest
    ? { href: "/manage/products/requests", label: "Requests" }
    : fromScan
      ? { href: "/scan", label: "Scan" }
      : { href: "/manage/products", label: "Products" };
  const doneHref = back.href;
  const details = [product.brand, product.size].filter(Boolean).join(" · ");

  return (
    <>
      <Link
        href={doneHref}
        className={cn(
          buttonVariants({ variant: "ghost" }),
          "-ml-3 h-12 self-start gap-2 px-3 text-base",
        )}
      >
        <ArrowLeft aria-hidden="true" className="size-5" />
        {back.label}
      </Link>

      <h1 className="text-3xl font-bold tracking-tight">Edit product</h1>

      {editRequest ? (
        <div className="flex gap-3 rounded-lg bg-primary/5 px-4 py-3 ring-1 ring-primary/30">
          <MessageSquare
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-primary"
          />
          <div className="flex min-w-0 flex-col gap-0.5 text-base">
            <p className="font-medium">
              {editRequest.requestedBy.name} suggested a fix
            </p>
            {editRequest.proposedName ? (
              <p className="wrap-break-word">
                Name: {editRequest.proposedName}
              </p>
            ) : null}
            {editRequest.note ? (
              <p className="wrap-break-word text-muted-foreground">
                &ldquo;{editRequest.note}&rdquo;
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">From the product database</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-4">
          {product.imageUrl ? (
            <ProductImagePreview src={product.imageUrl} />
          ) : null}
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-base wrap-break-word">
              {product.sharedName ?? "No name"}
            </p>
            {details ? (
              <p className="text-sm text-muted-foreground wrap-break-word">
                {details}
              </p>
            ) : null}
            <p className="font-mono text-sm tracking-wider text-muted-foreground">
              {product.barcodeValue}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Your store</CardTitle>
        </CardHeader>
        <CardContent>
          <ProductEditForm
            gtin={gtin}
            requestId={editRequest?.id}
            defaultLeadDays={user.store.defaultLeadDays}
            doneHref={doneHref}
            defaultValues={{
              name:
                editRequest?.proposedName ??
                product.storeName ??
                product.sharedName ??
                "",
              itemNumber: product.itemNumber ?? "",
              aisle: product.aisle ?? "",
              section: product.section ?? "",
              shelf: product.shelf ?? "",
              leadDays: product.leadDays?.toString() ?? "",
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}

export function ProductEditSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <div className="h-12 w-24 animate-pulse rounded-lg bg-muted" />
      <div className="h-9 w-48 animate-pulse rounded-md bg-muted" />
      <div className="h-32 w-full animate-pulse rounded-xl bg-muted" />
      <div className="h-96 w-full animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
