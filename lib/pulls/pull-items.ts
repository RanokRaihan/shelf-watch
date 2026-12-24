import "server-only";

import { z } from "zod";

import type { BarcodeFormat, Prisma } from "@/app/generated/prisma/client";
import { AppError } from "@/lib/core/errors";
import { db } from "@/lib/db";
import { isAllowedImageUrl } from "@/lib/products/image-hosts";
import { emptyToNull } from "@/lib/format/text";
import { productDisplayName } from "@/lib/products/products";
import { dayToDbDate, dbDateToDay, todayIn } from "@/lib/pulls/pull-dates";
import {
  pullItemFieldsSchema,
  type CreatePullItemValues,
} from "@/lib/validations/scan.validation";

export type PendingPullItem = { id: string; expiryDate: string | null; pullDate: string };

export type PullItemActor = { storeId: string; userId: string; timezone: string };

export async function listPendingPullItems(
  storeId: string,
  gtin: string,
): Promise<PendingPullItem[]> {
  const rows = await db.pullItem.findMany({
    where: { storeId, gtin, status: "PENDING" },
    orderBy: [{ pullDate: "asc" }, { createdAt: "asc" }],
    select: { id: true, expiryDate: true, pullDate: true },
  });
  return rows.map((row) => ({
    id: row.id,
    expiryDate: row.expiryDate ? dbDateToDay(row.expiryDate) : null,
    pullDate: dbDateToDay(row.pullDate),
  }));
}

// Serializes saves for this product, so two phones can't both pass the duplicate check.
async function lockStoreProduct(tx: Prisma.TransactionClient, storeId: string, gtin: string) {
  await tx.$queryRaw`SELECT id FROM "StoreProduct" WHERE "storeId" = ${storeId} AND gtin = ${gtin} FOR UPDATE`;
}

type PullItemDates = { storeId: string; gtin: string; expiryDate: Date | null; pullDate: Date };

// Call after `lockStoreProduct`. `exceptId` is the item being put back.
async function assertNoPendingDuplicate(
  tx: Prisma.TransactionClient,
  { storeId, gtin, expiryDate, pullDate }: PullItemDates,
  exceptId?: string,
) {
  const duplicate = await tx.pullItem.findFirst({
    where: { storeId, gtin, status: "PENDING", expiryDate, pullDate, id: { not: exceptId } },
    select: { id: true },
  });
  if (duplicate) {
    throw new AppError("CONFLICT", "This product already has a pull item with these dates.", {
      pullDate: ["This product already has a pull item with these dates"],
    });
  }
}

/** Saves a pending pull item and writes the location back to the store's product. */
export async function createPullItem(
  actor: PullItemActor,
  input: CreatePullItemValues,
): Promise<{ productName: string }> {
  const parsed = pullItemFieldsSchema(todayIn(actor.timezone)).safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      "VALIDATION",
      "Check the highlighted fields.",
      z.flattenError(parsed.error).fieldErrors,
    );
  }
  const values = parsed.data;
  const expiryDate = values.expiryDate === "" ? null : dayToDbDate(values.expiryDate);
  const pullDate = dayToDbDate(values.pullDate);

  return db.$transaction(async (tx) => {
    const storeProduct = await tx.storeProduct.findUnique({
      where: { storeId_gtin: { storeId: actor.storeId, gtin: input.gtin } },
      select: { id: true, name: true, product: { select: { name: true } } },
    });
    if (!storeProduct) {
      throw new AppError("NOT_FOUND", "We couldn't find this product. Scan it again.");
    }

    const { storeId } = actor;
    await lockStoreProduct(tx, storeId, input.gtin);
    await assertNoPendingDuplicate(tx, { storeId, gtin: input.gtin, expiryDate, pullDate });

    const productName = productDisplayName(storeProduct.name, storeProduct.product.name);
    await tx.pullItem.create({
      data: {
        storeId: actor.storeId,
        gtin: input.gtin,
        productName,
        expiryDate,
        pullDate,
        createdById: actor.userId,
        events: { create: { userId: actor.userId, action: "CREATED" } },
      },
    });
    await tx.storeProduct.update({
      where: { id: storeProduct.id },
      data: {
        aisle: emptyToNull(values.aisle),
        section: emptyToNull(values.section),
        shelf: emptyToNull(values.shelf),
      },
    });
    return { productName };
  });
}

export type PullBucket = "previous" | "today" | "upcoming";

export type PullBucketCounts = Record<PullBucket, number>;

export type PullItemCard = {
  id: string;
  name: string;
  brand: string | null;
  size: string | null;
  barcodeFormat: BarcodeFormat;
  barcodeValue: string;
  imageUrl: string | null;
  expiryDate: string | null;
  pullDate: string;
  aisle: string | null;
  section: string | null;
  shelf: string | null;
  category: string | null;
  itemNumber: string | null;
  addedBy: string;
  addedOn: string;
};

export type PullMark = { status: "PULLED"; quantity: number } | { status: "SKIPPED" };

function bucketWhere(storeId: string, bucket: PullBucket, today: string) {
  const day = dayToDbDate(today);
  const pullDate = bucket === "previous" ? { lt: day } : bucket === "today" ? day : { gt: day };
  return { storeId, status: "PENDING" as const, pullDate };
}

export async function countPullBuckets(storeId: string, today: string): Promise<PullBucketCounts> {
  const [previous, todayCount, upcoming] = await Promise.all([
    db.pullItem.count({ where: bucketWhere(storeId, "previous", today) }),
    db.pullItem.count({ where: bucketWhere(storeId, "today", today) }),
    db.pullItem.count({ where: bucketWhere(storeId, "upcoming", today) }),
  ]);
  return { previous, today: todayCount, upcoming };
}

/** The first names on today's list, in list order, for the daily pull text. */
export async function listTodayPullNames(storeId: string, today: string, take: number): Promise<string[]> {
  const rows = await db.pullItem.findMany({
    where: bucketWhere(storeId, "today", today),
    orderBy: [{ pullDate: "asc" }, { createdAt: "asc" }],
    select: { productName: true, product: { select: { name: true } } },
    take,
  });
  return rows.map((row) => row.productName ?? productDisplayName(null, row.product.name));
}

export async function listPullItems(
  storeId: string,
  timezone: string,
  bucket: PullBucket,
): Promise<PullItemCard[]> {
  const rows = await db.pullItem.findMany({
    where: bucketWhere(storeId, bucket, todayIn(timezone)),
    orderBy: [{ pullDate: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      gtin: true,
      productName: true,
      expiryDate: true,
      pullDate: true,
      createdAt: true,
      createdBy: { select: { name: true } },
      product: {
        select: {
          name: true,
          brand: true,
          size: true,
          category: true,
          imageUrl: true,
          barcodeFormat: true,
          barcodeValue: true,
        },
      },
    },
  });
  if (rows.length === 0) return [];

  const storeProducts = await db.storeProduct.findMany({
    where: { storeId, gtin: { in: [...new Set(rows.map((row) => row.gtin))] } },
    select: {
      gtin: true,
      aisle: true,
      section: true,
      shelf: true,
      categoryName: true,
      itemNumber: true,
    },
  });
  const locations = new Map(storeProducts.map((row) => [row.gtin, row]));

  return rows.map((row) => {
    const location = locations.get(row.gtin);
    return {
      id: row.id,
      name: row.productName ?? productDisplayName(null, row.product.name),
      brand: row.product.brand,
      size: row.product.size,
      barcodeFormat: row.product.barcodeFormat,
      barcodeValue: row.product.barcodeValue,
      // next/image only loads allowed hosts.
      imageUrl:
        row.product.imageUrl && isAllowedImageUrl(row.product.imageUrl)
          ? row.product.imageUrl
          : null,
      expiryDate: row.expiryDate ? dbDateToDay(row.expiryDate) : null,
      pullDate: dbDateToDay(row.pullDate),
      aisle: location?.aisle ?? null,
      section: location?.section ?? null,
      shelf: location?.shelf ?? null,
      category: location?.categoryName ?? row.product.category,
      itemNumber: location?.itemNumber ?? null,
      addedBy: row.createdBy.name,
      addedOn: todayIn(timezone, row.createdAt),
    };
  });
}

/** Marks a pending item due today or earlier; upcoming items can't be marked. */
export async function markPullItem(
  actor: PullItemActor,
  id: string,
  mark: PullMark,
): Promise<void> {
  const today = dayToDbDate(todayIn(actor.timezone));
  const data =
    mark.status === "PULLED"
      ? { status: mark.status, pulledAt: new Date(), pulledQuantity: mark.quantity }
      : { status: mark.status, pulledAt: null, pulledQuantity: null };
  await db.$transaction(async (tx) => {
    const { count } = await tx.pullItem.updateMany({
      where: { id, storeId: actor.storeId, status: "PENDING", pullDate: { lte: today } },
      data,
    });
    if (count === 0) throw new AppError("CONFLICT", "This item was already handled.");
    await tx.pullEvent.create({ data: { pullItemId: id, userId: actor.userId, action: mark.status } });
  });
}

/** Soft-deletes a pending item, whatever its pull date. */
export async function deletePullItem(actor: PullItemActor, id: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const { count } = await tx.pullItem.updateMany({
      where: { id, storeId: actor.storeId, status: "PENDING" },
      data: { status: "DELETED" },
    });
    if (count === 0) throw new AppError("CONFLICT", "This item was already handled.");
    await tx.pullEvent.create({ data: { pullItemId: id, userId: actor.userId, action: "DELETED" } });
  });
}

/** Puts a pulled, skipped or deleted item back on the list. */
export async function undoPullItem(actor: PullItemActor, id: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const item = await tx.pullItem.findFirst({
      where: { id, storeId: actor.storeId },
      select: { storeId: true, gtin: true, expiryDate: true, pullDate: true },
    });
    if (!item) throw new AppError("NOT_FOUND", "We couldn't find this item.");
    await lockStoreProduct(tx, item.storeId, item.gtin);

    const { count } = await tx.pullItem.updateMany({
      where: { id, storeId: actor.storeId, status: { in: ["PULLED", "SKIPPED", "DELETED"] } },
      data: { status: "PENDING", pulledAt: null, pulledQuantity: null },
    });
    if (count === 0) throw new AppError("CONFLICT", "This item is already back on the list.");
    await assertNoPendingDuplicate(tx, item, id);
    await tx.pullEvent.create({ data: { pullItemId: id, userId: actor.userId, action: "EDITED" } });
  });
}
