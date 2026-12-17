import type { ProductSource } from "@/app/generated/prisma/client";
import type { RateLimitRule } from "@/lib/core/rate-limit";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// One budget for the whole chain, and a shorter one per provider so one slow API can't use it all.
export const CHAIN_BUDGET_MS = 8000;
export const PROVIDER_TIMEOUT_MS = 4000;

// NOT_FOUND and FAILED rows are looked up again on scan once they're this old.
export const RELOOKUP_AFTER_DAYS = 30;

// One key per provider and window length, so a minute and a day window never share a row.
export function providerCapKey(source: ProductSource, rule: RateLimitRule): string {
  return `lookup:provider:${source}:${rule.windowMs}`;
}

// Sized just under each provider's free limit. Hitting one skips only that provider.
export function providerCaps(source: ProductSource): RateLimitRule[] {
  switch (source) {
    case "OPENFDA":
      // 240/min either way; 1,000/day per IP without a key, 120,000/day with one.
      return [
        { limit: 200, windowMs: MINUTE },
        { limit: process.env.OPENFDA_API_KEY ? 100_000 : 900, windowMs: DAY },
      ];
    case "OPEN_FOOD_FACTS":
    case "OPEN_BEAUTY_FACTS":
    case "OPEN_PET_FOOD_FACTS":
    case "OPEN_PRODUCTS_FACTS":
      // About 100 product reads a minute per server IP.
      return [{ limit: 80, windowMs: MINUTE }];
    case "USDA_FDC":
      // api.data.gov keys allow 1,000 requests an hour.
      return [{ limit: 900, windowMs: HOUR }];
    case "UPCITEMDB":
      // Free trial: 100 a day, bursts of 6 a minute.
      return [
        { limit: 5, windowMs: MINUTE },
        { limit: 95, windowMs: DAY },
      ];
  }
}
