import "server-only";

import type { ProductSource } from "@/app/generated/prisma/client";
import { logError } from "@/lib/core/log";
import { hitRateLimit } from "@/lib/core/rate-limit";
import { isAllowedImageUrl } from "@/lib/products/image-hosts";
import {
  CHAIN_BUDGET_MS,
  PROVIDER_TIMEOUT_MS,
  providerCapKey,
  providerCaps,
} from "@/lib/products/lookup/lookup-config";
import { openFda } from "@/lib/products/lookup/openfda";
import { openFoodFacts } from "@/lib/products/lookup/open-food-facts";
import type { ProductProvider, ProviderProduct } from "@/lib/products/lookup/product-provider";
import { upcItemDb } from "@/lib/products/lookup/upcitemdb";
import { usdaFdc } from "@/lib/products/lookup/usda-fdc";
import {
  PRODUCT_BRAND_MAX,
  PRODUCT_NAME_MAX,
  PRODUCT_SIZE_MAX,
} from "@/lib/validations/scan.validation";

// Tried in order; the first match wins.
export const PROVIDERS: ProductProvider[] = [openFda, openFoodFacts, usdaFdc, upcItemDb];

export type LookupFailure = { source: ProductSource; reason: "capped" | "error" };

export type ExternalLookup =
  | { kind: "found"; source: ProductSource; product: ProviderProduct }
  | { kind: "not-found" }
  | { kind: "failed"; failures: LookupFailure[] };

function clip(value: string, max: number): string {
  return value.trim().slice(0, max).trim();
}

// Third-party text goes into our form, so it gets the same limits as typed text.
export function cleanProduct(product: ProviderProduct): ProviderProduct {
  const name = clip(product.name, PRODUCT_NAME_MAX);
  return {
    name: /^\d+$/.test(name) ? "" : name,
    brand: clip(product.brand, PRODUCT_BRAND_MAX),
    size: clip(product.size, PRODUCT_SIZE_MAX),
    imageUrl: isAllowedImageUrl(product.imageUrl) ? product.imageUrl : "",
  };
}

async function underCaps(source: ProductSource): Promise<boolean> {
  for (const rule of providerCaps(source)) {
    if (!(await hitRateLimit(providerCapKey(source, rule), rule))) {
      return false;
    }
  }
  return true;
}

/**
 * Asks each provider in order. Skipped providers (wrong barcode range, no key) don't count;
 * a capped, erroring or timed-out one makes a miss a failed lookup. Saves nothing.
 */
export async function lookUpExternalProduct(
  gtin: string,
  providers: ProductProvider[] = PROVIDERS,
): Promise<ExternalLookup> {
  const budget = AbortSignal.timeout(CHAIN_BUDGET_MS);
  const failures: LookupFailure[] = [];

  for (const provider of providers) {
    if (provider.appliesTo && !provider.appliesTo(gtin)) continue;
    if (provider.isEnabled && !provider.isEnabled()) continue;
    if (budget.aborted) {
      failures.push({ source: provider.source, reason: "error" });
      continue;
    }
    if (!(await underCaps(provider.source))) {
      console.warn(`[lookup] ${provider.source} cap reached`);
      failures.push({ source: provider.source, reason: "capped" });
      continue;
    }
    try {
      const signal = AbortSignal.any([budget, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)]);
      const result = await provider.lookUp(gtin, signal);
      if (result.kind === "found") {
        return {
          kind: "found",
          source: result.source ?? provider.source,
          product: cleanProduct(result.product),
        };
      }
    } catch (error) {
      failures.push({ source: provider.source, reason: "error" });
      logError(`[lookup] ${provider.source} failed`, error);
    }
  }

  return failures.length > 0 ? { kind: "failed", failures } : { kind: "not-found" };
}
