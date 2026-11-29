"use server";

import { requireSession } from "@/lib/auth/session";
import { parseBarcode, type ParsedBarcode } from "@/lib/barcode/gtin";
import { ok } from "@/lib/core/action-result";
import { AppError } from "@/lib/core/errors";
import { createAction } from "@/lib/core/safe-action";
import {
  lookUpStoreProduct,
  saveStoreProduct,
  type ProductPrefill,
  type StoreProductDetails,
} from "@/lib/products/products";
import { createPullItem, listPendingPullItems, type PendingPullItem } from "@/lib/pulls/pull-items";
import {
  barcodeLookupSchema,
  createProductSchema,
  createPullItemSchema,
} from "@/lib/validations/scan.validation";

export type BarcodeLookupResult =
  | {
      kind: "known";
      barcode: ParsedBarcode;
      product: StoreProductDetails;
      pendingItems: PendingPullItem[];
    }
  | { kind: "needs-details"; barcode: ParsedBarcode; prefill: ProductPrefill }
  | { kind: "lookup-failed"; barcode: ParsedBarcode };

// The store comes from the session, never from the client.
async function actor() {
  const { user } = await requireSession();
  return {
    storeId: user.storeId,
    userId: user.id,
    timezone: user.store.timezone,
    defaultLeadDays: user.store.defaultLeadDays,
  };
}

function parseOrThrow(barcode: string, format?: ParsedBarcode["barcodeFormat"]): ParsedBarcode {
  const parsed = parseBarcode(barcode, format);
  if (!parsed.ok) throw new AppError("VALIDATION", "Couldn't read that barcode.");
  return parsed.barcode;
}

export const lookUpBarcodeAction = createAction(
  barcodeLookupSchema,
  async ({ barcode, format }): Promise<BarcodeLookupResult> => {
    const store = await actor();
    const parsed = parseOrThrow(barcode, format);
    const lookup = await lookUpStoreProduct(store, parsed);
    if (lookup.kind !== "known") return { ...lookup, barcode: parsed };
    const pendingItems = await listPendingPullItems(store.storeId, parsed.gtin);
    return { kind: "known", barcode: parsed, product: lookup.product, pendingItems };
  },
);

export const createProductAction = createAction(createProductSchema, async (values) => {
  const store = await actor();
  return saveStoreProduct(store, parseOrThrow(values.barcode, values.format), values);
});

export const createPullItemAction = createAction(createPullItemSchema, async (values) => {
  const result = await createPullItem(await actor(), values);
  return ok(result, "Pull date saved");
});
