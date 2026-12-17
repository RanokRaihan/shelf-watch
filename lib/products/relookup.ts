import "server-only";

import type { LookupStatus, ProductSource } from "@/app/generated/prisma/client";
import { db } from "@/lib/db";
import { emptyToNull } from "@/lib/format/text";
import { RELOOKUP_AFTER_DAYS } from "@/lib/products/lookup/lookup-config";
import {
  lookUpExternalProduct,
  type ExternalLookup,
} from "@/lib/products/lookup/lookup-external-product";
import type { ProviderProduct } from "@/lib/products/lookup/product-provider";

const DAY_MS = 24 * 60 * 60 * 1000;

export type RelookupRow = { gtin: string; lookupStatus: LookupStatus; lookedUpAt: Date };

export type RelookupResult = {
  outcome: "upgraded" | "still-unknown" | "failed" | "skipped";
  lookup?: ExternalLookup;
};

// The only Product fields a provider fills. Shared by the first save and the upgrade.
export function providerFields(source: ProductSource, product: ProviderProduct) {
  return {
    name: emptyToNull(product.name),
    brand: emptyToNull(product.brand),
    size: emptyToNull(product.size),
    imageUrl: emptyToNull(product.imageUrl),
    source,
  };
}

export function isRelookupDue(row: RelookupRow, now = new Date()): boolean {
  if (row.lookupStatus === "FOUND") return false;
  return now.getTime() - row.lookedUpAt.getTime() >= RELOOKUP_AFTER_DAYS * DAY_MS;
}

/**
 * Asks the providers again for a NOT_FOUND or FAILED row. Writes only if the row is still
 * exactly as read, so of two racing calls one wins and a FOUND row is never touched.
 */
export async function relookUpProduct(
  row: RelookupRow,
  lookUp: (gtin: string) => Promise<ExternalLookup> = lookUpExternalProduct,
): Promise<RelookupResult> {
  if (row.lookupStatus === "FOUND") return { outcome: "skipped" };
  const lookup = await lookUp(row.gtin);
  if (lookup.kind === "failed") return { outcome: "failed", lookup };

  const where = {
    gtin: row.gtin,
    lookupStatus: { in: ["NOT_FOUND", "FAILED"] as LookupStatus[] },
    lookedUpAt: row.lookedUpAt,
  };
  const now = new Date();
  if (lookup.kind === "found") {
    const { count } = await db.product.updateMany({
      where,
      data: { ...providerFields(lookup.source, lookup.product), lookupStatus: "FOUND", lookedUpAt: now },
    });
    return { outcome: count === 1 ? "upgraded" : "skipped", lookup };
  }
  const { count } = await db.product.updateMany({ where, data: { lookedUpAt: now } });
  return { outcome: count === 1 ? "still-unknown" : "skipped", lookup };
}
