import "server-only";

import { z } from "zod";

import { USER_AGENT, type ProductProvider } from "@/lib/products/lookup/product-provider";

const API_URL = "https://api.fda.gov/drug/ndc.json";

const responseSchema = z.object({
  results: z
    .array(
      z.object({
        brand_name: z.string().optional(),
        generic_name: z.string().optional(),
        labeler_name: z.string().optional(),
        packaging: z
          .array(z.object({ package_ndc: z.string().optional(), description: z.string().optional() }))
          .optional(),
      }),
    )
    .optional(),
});

type NdcPackage = { package_ndc?: string; description?: string };

// A drug UPC is "3" + the 10-digit NDC + check digit, so the 14-digit GTIN starts with "003".
export function isNdcGtin(gtin: string): boolean {
  return gtin.startsWith("003");
}

// "1 BOTTLE in 1 CARTON (…) / 24 TABLET, FILM COATED in 1 BOTTLE" → "24 TABLET, FILM COATED"
export function packageSize(packaging: NdcPackage[] | undefined, gtin: string): string {
  const ndc = gtin.slice(3, 13);
  const match = packaging?.find((p) => p.package_ndc?.replace(/-/g, "") === ndc);
  const inner = match?.description?.split("/").at(-1)?.trim() ?? "";
  return inner.replace(/\s+in\s+1\s+.*$/i, "").trim();
}

export const openFda: ProductProvider = {
  source: "OPENFDA",
  appliesTo: isNdcGtin,
  async lookUp(gtin, signal) {
    const params = new URLSearchParams({ search: `openfda.upc:"${gtin.slice(1)}"`, limit: "1" });
    const key = process.env.OPENFDA_API_KEY;
    if (key) params.set("api_key", key);
    const response = await fetch(`${API_URL}?${params}`, {
      signal,
      headers: { "User-Agent": USER_AGENT },
      cache: "no-store",
    });
    if (response.status === 404) return { kind: "not-found" };
    if (!response.ok) throw new Error(`openFDA answered ${response.status}`);

    const drug = responseSchema.parse(await response.json()).results?.[0];
    if (!drug) return { kind: "not-found" };
    return {
      kind: "found",
      product: {
        name: drug.brand_name || drug.generic_name || "",
        brand: drug.labeler_name ?? "",
        size: packageSize(drug.packaging, gtin),
        imageUrl: "",
      },
    };
  },
};
