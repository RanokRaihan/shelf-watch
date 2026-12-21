import "server-only";

import type { Prisma } from "@/app/generated/prisma/client";
import type { ParsedBarcode } from "@/lib/barcode/gtin";
import { assertRateLimit, RATE_LIMITS } from "@/lib/core/rate-limit";
import { db } from "@/lib/db";
import { emptyToNull } from "@/lib/format/text";
import {
  lookUpExternalProduct,
  type ExternalLookup,
} from "@/lib/products/lookup/lookup-external-product";
import { isRelookupDue, providerFields, relookUpProduct } from "@/lib/products/relookup";

export type ScanStore = { storeId: string; defaultLeadDays: number };

export type StoreProductDetails = {
  gtin: string;
  name: string;
  brand: string | null;
  size: string | null;
  imageUrl: string | null;
  aisle: string | null;
  section: string | null;
  shelf: string | null;
  leadDays: number;
};

// provider: a product database knows it. unknown: we have the barcode but no name.
// manual: the lookup failed, so nothing is saved yet and brand and size can be typed.
export type ProductOrigin = "provider" | "unknown" | "manual";

export type ProductPrefill = {
  origin: ProductOrigin;
  name: string;
  brand: string;
  size: string;
  imageUrl: string;
};

export type StoreProductLookup =
  | { kind: "known"; product: StoreProductDetails }
  | { kind: "needs-details"; prefill: ProductPrefill }
  | { kind: "lookup-failed" };

export type StoreProductInput = { name: string; brand: string; size: string };

const productSelect = {
  name: true,
  brand: true,
  size: true,
  imageUrl: true,
  lookupStatus: true,
  lookedUpAt: true,
} as const;

type ProductRow = Prisma.ProductGetPayload<{ select: typeof productSelect }>;

const storeProductInclude = {
  product: { select: { name: true, brand: true, size: true, imageUrl: true } },
} as const;

type StoreProductRow = Prisma.StoreProductGetPayload<{ include: typeof storeProductInclude }>;

// The store's own name overrides the shared one.
export function productDisplayName(storeName: string | null, sharedName: string | null): string {
  return storeName ?? sharedName ?? "Unnamed product";
}

// Saved on the store only when it differs, so a provider fix still shows.
export function storeNameFor(typed: string, sharedName: string | null): string | null {
  return typed === sharedName ? null : typed;
}

// Pending items keep the name they were saved with, so a rename has to reach them too.
export function renamePendingPullItems(
  tx: Prisma.TransactionClient,
  storeId: string,
  gtin: string,
  productName: string,
) {
  return tx.pullItem.updateMany({
    where: { storeId, gtin, status: "PENDING" },
    data: { productName },
  });
}

function toDetails(row: StoreProductRow, defaultLeadDays: number): StoreProductDetails {
  return {
    gtin: row.gtin,
    name: productDisplayName(row.name, row.product.name),
    brand: row.product.brand,
    size: row.product.size,
    imageUrl: row.product.imageUrl,
    aisle: row.aisle,
    section: row.section,
    shelf: row.shelf,
    leadDays: row.leadDays ?? defaultLeadDays,
  };
}

function touchStoreProduct(client: Prisma.TransactionClient, storeId: string, gtin: string) {
  return client.storeProduct.update({
    where: { storeId_gtin: { storeId, gtin } },
    data: { lastScannedAt: new Date() },
    include: storeProductInclude,
  });
}

// Only provider data goes into the shared row. A failed lookup saves nothing, so it can be retried.
async function saveLookedUpProduct(
  barcode: ParsedBarcode,
  lookup: Exclude<ExternalLookup, { kind: "failed" }>,
): Promise<ProductRow> {
  return db.product.upsert({
    where: { gtin: barcode.gtin },
    update: {},
    create: {
      gtin: barcode.gtin,
      barcodeFormat: barcode.barcodeFormat,
      barcodeValue: barcode.barcodeValue,
      ...(lookup.kind === "found" ? providerFields(lookup.source, lookup.product) : {}),
      lookupStatus: lookup.kind === "found" ? "FOUND" : "NOT_FOUND",
      lookedUpAt: new Date(),
    },
    select: productSelect,
  });
}

/**
 * Our database first, then the providers. A stale NOT_FOUND or FAILED row is looked up again.
 * Known means this store has saved the product and it has a name; anything else needs the form.
 */
export async function lookUpStoreProduct(
  store: ScanStore,
  barcode: ParsedBarcode,
): Promise<StoreProductLookup> {
  const { gtin } = barcode;
  await assertRateLimit(`lookup:store:${store.storeId}`, RATE_LIMITS.lookupStore);
  let product = await db.product.findUnique({ where: { gtin }, select: productSelect });
  if (!product) {
    const lookup = await lookUpExternalProduct(gtin);
    if (lookup.kind === "failed") return { kind: "lookup-failed" };
    product = await saveLookedUpProduct(barcode, lookup);
  } else if (isRelookupDue({ gtin, ...product })) {
    const { outcome } = await relookUpProduct({ gtin, ...product });
    if (outcome !== "failed") {
      product = await db.product.findUniqueOrThrow({ where: { gtin }, select: productSelect });
    }
  }

  const storeProduct = await db.storeProduct.findUnique({
    where: { storeId_gtin: { storeId: store.storeId, gtin } },
    select: { name: true },
  });
  const name = storeProduct?.name ?? product.name;

  if (storeProduct && name) {
    const row = await touchStoreProduct(db, store.storeId, gtin);
    return { kind: "known", product: toDetails(row, store.defaultLeadDays) };
  }

  return {
    kind: "needs-details",
    prefill: {
      origin: product.lookupStatus === "FOUND" ? "provider" : "unknown",
      name: name ?? "",
      brand: product.brand ?? "",
      size: product.size ?? "",
      imageUrl: product.imageUrl ?? "",
    },
  };
}

/**
 * Saves the product form for this store. The typed name goes on `StoreProduct`, only while the
 * product has no name yet: renaming needs `products.edit` or an approved request. The shared
 * `Product` is never changed here. Brand and size are used only when no `Product` exists yet
 * (manual entry after a failed lookup).
 */
export async function saveStoreProduct(
  store: ScanStore,
  barcode: ParsedBarcode,
  input: StoreProductInput,
): Promise<StoreProductDetails> {
  const { gtin } = barcode;
  await assertRateLimit(`product-save:store:${store.storeId}`, RATE_LIMITS.productSaveStore);
  const row = await db.$transaction(async (tx) => {
    const product = await tx.product.upsert({
      where: { gtin },
      update: {},
      create: {
        gtin,
        barcodeFormat: barcode.barcodeFormat,
        barcodeValue: barcode.barcodeValue,
        brand: emptyToNull(input.brand),
        size: emptyToNull(input.size),
        lookupStatus: "FAILED",
        lookedUpAt: new Date(),
      },
      select: { name: true },
    });
    const now = new Date();
    const [saved] = await tx.$queryRaw<{ name: string | null }[]>`
      SELECT name FROM "StoreProduct"
      WHERE "storeId" = ${store.storeId} AND gtin = ${gtin} FOR UPDATE`;
    if (saved && (saved.name ?? product.name)) return touchStoreProduct(tx, store.storeId, gtin);

    const name = storeNameFor(input.name, product.name);
    await renamePendingPullItems(tx, store.storeId, gtin, input.name);
    return tx.storeProduct.upsert({
      where: { storeId_gtin: { storeId: store.storeId, gtin } },
      create: { storeId: store.storeId, gtin, name, lastScannedAt: now },
      update: { name, lastScannedAt: now },
      include: storeProductInclude,
    });
  });
  return toDetails(row, store.defaultLeadDays);
}
