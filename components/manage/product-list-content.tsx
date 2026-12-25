import { Search } from "lucide-react";
import Form from "next/form";
import Link from "next/link";

import { ROW_CLASS, ROW_LINK_CLASS, RowChevron } from "@/components/manage/member-row";
import { SegmentLinks } from "@/components/manage/segment-links";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requirePermission } from "@/lib/auth/session";
import { locationText } from "@/lib/format/location";
import {
  listStoreProducts,
  PRODUCT_LIST_LIMIT,
  type StoreProductListItem,
} from "@/lib/products/store-products";
import { cn } from "@/lib/utils";
import {
  productListQuerySchema,
  type ProductFilter,
} from "@/lib/validations/product-list.validation";

const FILTER_LABELS: Record<ProductFilter, string> = {
  all: "All",
  "no-location": "No location",
  "no-name": "No name",
};

function listHref(q: string, filter: ProductFilter): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (filter !== "all") params.set("filter", filter);
  const query = params.toString();
  return query ? `/manage/products?${query}` : "/manage/products";
}

function ProductRow({ product }: { product: StoreProductListItem }) {
  const details = [product.brand, product.size].filter(Boolean).join(" · ");
  const location = locationText(product);
  return (
    <li className={cn(ROW_CLASS, "flex min-h-12 items-center gap-3 px-4 py-3")}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link
          href={`/manage/products/${product.gtin}`}
          className={cn(ROW_LINK_CLASS, "truncate text-base font-medium")}
        >
          {product.name}
        </Link>
        {details ? <p className="truncate text-sm text-muted-foreground">{details}</p> : null}
        <p className="truncate text-sm text-muted-foreground">
          {location || "No location"}
          {product.itemNumber ? ` · #${product.itemNumber}` : ""}
        </p>
      </div>
      <RowChevron />
    </li>
  );
}

// `/manage/products`: the store's products, with search and gap filters. Render inside Suspense.
export async function ProductListContent({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; filter?: string | string[] }>;
}) {
  const query = productListQuerySchema.parse(await searchParams);
  const { user } = await requirePermission("products.edit", { next: listHref(query.q, query.filter) });
  const { products, hasMore } = await listStoreProducts(user.storeId, query);
  const searching = query.q !== "" || query.filter !== "all";

  return (
    <>
      <div className="flex flex-col gap-3">
        <Form action="/manage/products" className="flex gap-2" role="search">
          {query.filter !== "all" ? <input type="hidden" name="filter" value={query.filter} /> : null}
          <Input
            key={query.q}
            name="q"
            type="search"
            defaultValue={query.q}
            placeholder="Name, brand, barcode or item #"
            aria-label="Search products"
            maxLength={100}
            className="h-10 flex-1 text-base"
          />
          <Button type="submit" variant="outline" className="h-10 gap-1.5 px-3 text-base">
            <Search aria-hidden="true" className="size-4" />
            Search
          </Button>
        </Form>
        <SegmentLinks
          label="Filter products"
          links={(Object.keys(FILTER_LABELS) as ProductFilter[]).map((filter) => ({
            href: listHref(query.q, filter),
            label: FILTER_LABELS[filter],
            active: filter === query.filter,
          }))}
        />
      </div>

      {products.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">
              {searching ? "No products match" : "No products yet"}
            </CardTitle>
            <CardDescription className="text-base">
              {searching
                ? "Try another search or filter."
                : "Products show up here after someone scans them."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          <Card className="py-0">
            <ul className="divide-y">
              {products.map((product) => (
                <ProductRow key={product.gtin} product={product} />
              ))}
            </ul>
          </Card>
          {hasMore ? (
            <p className="text-sm text-muted-foreground">
              Showing the {PRODUCT_LIST_LIMIT} most recently scanned. Search to find others.
            </p>
          ) : null}
        </div>
      )}
    </>
  );
}

export function ProductListSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      <div className="h-10 w-full animate-pulse rounded-lg bg-muted" />
      <div className="h-8 w-64 animate-pulse rounded-lg bg-muted" />
      <div className="flex flex-col divide-y rounded-xl ring-1 ring-foreground/10">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-2 px-4 py-3">
            <div className="h-5 w-56 animate-pulse rounded-md bg-muted" />
            <div className="h-4 w-32 animate-pulse rounded-md bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
