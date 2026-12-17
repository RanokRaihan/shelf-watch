import "server-only";

import { db } from "@/lib/db";
import { AppError } from "@/lib/core/errors";
import { emptyToNull } from "@/lib/format/text";
import {
  productDisplayName,
  renamePendingPullItems,
  storeNameFor,
} from "@/lib/products/products";
import type { UpdateStoreProductValues } from "@/lib/validations/product-edit.validation";
import type { ProductListQuery } from "@/lib/validations/product-list.validation";

/**
 * A store's own details for a product (name, item number, location, lead days). Callers pass
 * the store from the session. The shared `Product` is read-only here.
 */
export type StoreProductActor = { storeId: string; userId: string };

export type StoreProductForEdit = {
  gtin: string;
  barcodeValue: string;
  name: string;
  storeName: string | null;
  sharedName: string | null;
  brand: string | null;
  size: string | null;
  imageUrl: string | null;
  itemNumber: string | null;
  aisle: string | null;
  section: string | null;
  shelf: string | null;
  leadDays: number | null;
};

/** The product as this store sees it, or null when the store never saved it. */
export async function getStoreProductForEdit(
  storeId: string,
  gtin: string,
): Promise<StoreProductForEdit | null> {
  const row = await db.storeProduct.findUnique({
    where: { storeId_gtin: { storeId, gtin } },
    include: {
      product: {
        select: { name: true, brand: true, size: true, imageUrl: true, barcodeValue: true },
      },
    },
  });
  if (!row) return null;
  return {
    gtin: row.gtin,
    barcodeValue: row.product.barcodeValue,
    name: productDisplayName(row.name, row.product.name),
    storeName: row.name,
    sharedName: row.product.name,
    brand: row.product.brand,
    size: row.product.size,
    imageUrl: row.product.imageUrl,
    itemNumber: row.itemNumber,
    aisle: row.aisle,
    section: row.section,
    shelf: row.shelf,
    leadDays: row.leadDays,
  };
}

/** Saves a manager's edit. With `requestId`, that pending request is marked approved too. */
export async function updateStoreProduct(
  actor: StoreProductActor,
  input: UpdateStoreProductValues,
): Promise<{ name: string }> {
  const { storeId } = actor;
  return db.$transaction(async (tx) => {
    const row = await tx.storeProduct.findUnique({
      where: { storeId_gtin: { storeId, gtin: input.gtin } },
      select: { id: true, product: { select: { name: true } } },
    });
    if (!row) throw new AppError("NOT_FOUND", "We couldn't find this product in your store.");

    await tx.storeProduct.update({
      where: { id: row.id },
      data: {
        name: storeNameFor(input.name, row.product.name),
        itemNumber: emptyToNull(input.itemNumber),
        aisle: emptyToNull(input.aisle),
        section: emptyToNull(input.section),
        shelf: emptyToNull(input.shelf),
        leadDays: input.leadDays === "" ? null : Number(input.leadDays),
      },
    });
    await renamePendingPullItems(tx, storeId, input.gtin, input.name);

    if (input.requestId) {
      await tx.productEditRequest.updateMany({
        where: { id: input.requestId, storeId, gtin: input.gtin, status: "PENDING" },
        data: { status: "APPROVED", resolvedById: actor.userId, resolvedAt: new Date() },
      });
    }
    return { name: input.name };
  });
}

export type StoreProductListItem = {
  gtin: string;
  name: string;
  brand: string | null;
  size: string | null;
  itemNumber: string | null;
  aisle: string | null;
  section: string | null;
  shelf: string | null;
};

export const PRODUCT_LIST_LIMIT = 50;

/** The store's products, recently scanned first, filtered by `q` and the gap filter. */
export async function listStoreProducts(
  storeId: string,
  query: ProductListQuery,
): Promise<{ products: StoreProductListItem[]; hasMore: boolean }> {
  const { q, filter } = query;
  const contains = { contains: q, mode: "insensitive" as const };
  const rows = await db.storeProduct.findMany({
    where: {
      storeId,
      ...(filter === "no-location" ? { aisle: null, section: null, shelf: null } : {}),
      ...(filter === "no-name" ? { name: null, product: { name: null } } : {}),
      ...(q
        ? {
            OR: [
              { name: contains },
              { itemNumber: contains },
              { product: { name: contains } },
              { product: { brand: contains } },
              { product: { barcodeValue: { contains: q } } },
            ],
          }
        : {}),
    },
    orderBy: [{ lastScannedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
    take: PRODUCT_LIST_LIMIT + 1,
    select: {
      gtin: true,
      name: true,
      itemNumber: true,
      aisle: true,
      section: true,
      shelf: true,
      product: { select: { name: true, brand: true, size: true } },
    },
  });
  return {
    products: rows.slice(0, PRODUCT_LIST_LIMIT).map((row) => ({
      gtin: row.gtin,
      name: productDisplayName(row.name, row.product.name),
      brand: row.product.brand,
      size: row.product.size,
      itemNumber: row.itemNumber,
      aisle: row.aisle,
      section: row.section,
      shelf: row.shelf,
    })),
    hasMore: rows.length > PRODUCT_LIST_LIMIT,
  };
}
