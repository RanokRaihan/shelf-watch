import "server-only";

import { z } from "zod";

import { USER_AGENT, type ProductProvider } from "@/lib/products/lookup/product-provider";

const API_URL = "https://api.nal.usda.gov/fdc/v1/foods/search";

const responseSchema = z.object({
  foods: z
    .array(
      z.object({
        description: z.string().optional(),
        brandName: z.string().optional(),
        brandOwner: z.string().optional(),
        gtinUpc: z.string().optional(),
        packageWeight: z.string().nullish(),
      }),
    )
    .optional(),
});

const stripZeros = (digits: string) => digits.replace(/^0+/, "");

// FDC stores `gtinUpc` as 12, 13 or 14 digits, so ask for each length.
function gtinQuery(gtin: string): string {
  return [gtin, gtin.slice(1), gtin.slice(2)].map((code) => `gtinUpc:${code}`).join(" OR ");
}

export function usdaFdcApiKey(): string | undefined {
  return process.env.USDA_FDC_API_KEY || undefined;
}

export const usdaFdc: ProductProvider = {
  source: "USDA_FDC",
  isEnabled: () => Boolean(usdaFdcApiKey()),
  async lookUp(gtin, signal) {
    const params = new URLSearchParams({
      api_key: usdaFdcApiKey() ?? "",
      dataType: "Branded",
      pageSize: "5",
      query: gtinQuery(gtin),
    });
    const response = await fetch(`${API_URL}?${params}`, {
      signal,
      headers: { "User-Agent": USER_AGENT },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`USDA FoodData Central answered ${response.status}`);

    // Search is fuzzy, so only an exact barcode match counts.
    const food = responseSchema
      .parse(await response.json())
      .foods?.find((item) => item.gtinUpc && stripZeros(item.gtinUpc) === stripZeros(gtin));
    if (!food) return { kind: "not-found" };
    return {
      kind: "found",
      product: {
        name: food.description ?? "",
        brand: food.brandName || food.brandOwner || "",
        size: food.packageWeight ?? "",
        imageUrl: "",
      },
    };
  },
};
