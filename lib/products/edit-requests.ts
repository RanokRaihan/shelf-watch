import "server-only";

import { db } from "@/lib/db";
import { AppError } from "@/lib/core/errors";
import { assertRateLimit, RATE_LIMITS } from "@/lib/core/rate-limit";
import {
  productDisplayName,
  renamePendingPullItems,
  storeNameFor,
} from "@/lib/products/products";
import type { StoreProductActor } from "@/lib/products/store-products";
import type { RequestProductEditValues } from "@/lib/validations/product-edit.validation";

/**
 * Suggested fixes from colleagues. Every lookup is scoped by the session's `storeId`, so a
 * request id from another store behaves as if it doesn't exist.
 */
export type PendingEditRequest = {
  id: string;
  gtin: string;
  currentName: string;
  proposedName: string | null;
  note: string | null;
  requestedBy: string;
  createdAt: Date;
};

const ALREADY_HANDLED = "This request was already handled.";

/** Saves a suggestion. A second one from the same person for the same product replaces the first. */
export async function createEditRequest(
  actor: StoreProductActor,
  input: RequestProductEditValues,
): Promise<{ replaced: boolean }> {
  const { storeId, userId } = actor;
  await assertRateLimit(`edit-request:user:${userId}`, RATE_LIMITS.editRequestUser);
  return db.$transaction(async (tx) => {
    const storeProduct = await tx.storeProduct.findUnique({
      where: { storeId_gtin: { storeId, gtin: input.gtin } },
      select: { name: true, product: { select: { name: true } } },
    });
    if (!storeProduct) {
      throw new AppError("NOT_FOUND", "We couldn't find this product in your store.");
    }

    const currentName = productDisplayName(storeProduct.name, storeProduct.product.name);
    if (input.proposedName === currentName && input.note === "") {
      throw new AppError("VALIDATION", "That's already the name.", {
        proposedName: ["That's already the name"],
      });
    }

    const data = {
      proposedName: input.proposedName === "" ? null : input.proposedName,
      note: input.note === "" ? null : input.note,
    };
    const existing = await tx.productEditRequest.findFirst({
      where: { storeId, gtin: input.gtin, requestedById: userId, status: "PENDING" },
      select: { id: true },
    });
    if (existing) {
      await tx.productEditRequest.update({
        where: { id: existing.id },
        data: { ...data, createdAt: new Date() },
      });
      return { replaced: true };
    }
    await tx.productEditRequest.create({
      data: { ...data, storeId, gtin: input.gtin, requestedById: userId },
    });
    return { replaced: false };
  });
}

/** Waiting requests, oldest first. */
export async function listPendingEditRequests(storeId: string): Promise<PendingEditRequest[]> {
  const rows = await db.productEditRequest.findMany({
    where: { storeId, status: "PENDING" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      gtin: true,
      proposedName: true,
      note: true,
      createdAt: true,
      requestedBy: { select: { name: true } },
      product: {
        select: {
          name: true,
          storeProducts: { where: { storeId }, select: { name: true } },
        },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    gtin: row.gtin,
    currentName: productDisplayName(row.product.storeProducts[0]?.name ?? null, row.product.name),
    proposedName: row.proposedName,
    note: row.note,
    requestedBy: row.requestedBy.name,
    createdAt: row.createdAt,
  }));
}

/** How many requests are waiting, for the Requests tab badge. */
export async function countPendingEditRequests(storeId: string): Promise<number> {
  return db.productEditRequest.count({ where: { storeId, status: "PENDING" } });
}

/** A waiting request for this product, to prefill the edit page. */
export async function getPendingEditRequest(storeId: string, gtin: string, requestId: string) {
  return db.productEditRequest.findFirst({
    where: { id: requestId, storeId, gtin, status: "PENDING" },
    select: { id: true, proposedName: true, note: true, requestedBy: { select: { name: true } } },
  });
}

/** Applies the suggested name to the store's product and marks the request approved. */
export async function approveEditRequest(
  actor: StoreProductActor,
  requestId: string,
): Promise<{ name: string }> {
  const { storeId } = actor;
  return db.$transaction(async (tx) => {
    const request = await tx.productEditRequest.findFirst({
      where: { id: requestId, storeId, status: "PENDING" },
      select: { gtin: true, proposedName: true, product: { select: { name: true } } },
    });
    if (!request) throw new AppError("NOT_FOUND", ALREADY_HANDLED);
    if (!request.proposedName) {
      throw new AppError("VALIDATION", "This request has only a note. Open it to edit the product.");
    }

    // Conditional update, so two managers can't both approve it.
    const { count } = await tx.productEditRequest.updateMany({
      where: { id: requestId, storeId, status: "PENDING" },
      data: { status: "APPROVED", resolvedById: actor.userId, resolvedAt: new Date() },
    });
    if (count === 0) throw new AppError("NOT_FOUND", ALREADY_HANDLED);

    await tx.storeProduct.update({
      where: { storeId_gtin: { storeId, gtin: request.gtin } },
      data: { name: storeNameFor(request.proposedName, request.product.name) },
    });
    await renamePendingPullItems(tx, storeId, request.gtin, request.proposedName);
    return { name: request.proposedName };
  });
}

/** Closes a request without changing the product. */
export async function dismissEditRequest(actor: StoreProductActor, requestId: string): Promise<void> {
  const { count } = await db.productEditRequest.updateMany({
    where: { id: requestId, storeId: actor.storeId, status: "PENDING" },
    data: { status: "DISMISSED", resolvedById: actor.userId, resolvedAt: new Date() },
  });
  if (count === 0) throw new AppError("NOT_FOUND", ALREADY_HANDLED);
}
