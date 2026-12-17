import "server-only";

import { z } from "zod";

import { USER_AGENT, type ProductProvider } from "@/lib/products/lookup/product-provider";

// Free trial endpoint: no key, about 100 lookups a day.
const API_URL = "https://api.upcitemdb.com/prod/trial/lookup";

const responseSchema = z.object({
  code: z.string(),
  items: z
    .array(
      z.object({
        title: z.string().optional(),
        brand: z.string().optional(),
        size: z.string().optional(),
        images: z.array(z.string()).optional(),
      }),
    )
    .optional(),
});

// UPC-A for US codes, EAN-13 otherwise.
function toUpcItemDbCode(gtin: string): string {
  return gtin.startsWith("00") ? gtin.slice(2) : gtin.slice(1);
}

export const upcItemDb: ProductProvider = {
  source: "UPCITEMDB",
  async lookUp(gtin, signal) {
    const response = await fetch(`${API_URL}?upc=${toUpcItemDbCode(gtin)}`, {
      signal,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      cache: "no-store",
    });
    if (response.status === 404) return { kind: "not-found" };
    if (response.status !== 200 && response.status !== 400) {
      throw new Error(`UPCitemdb answered ${response.status}`);
    }

    const body = responseSchema.parse(await response.json());
    // A code it won't accept is one it can't know, not an outage.
    if (body.code === "INVALID_UPC") return { kind: "not-found" };
    if (body.code !== "OK") throw new Error(`UPCitemdb answered ${body.code}`);
    const item = body.items?.[0];
    if (!item) return { kind: "not-found" };
    return {
      kind: "found",
      product: {
        name: item.title ?? "",
        brand: item.brand ?? "",
        size: item.size ?? "",
        // Merchant image hosts aren't allowlisted, so cleanup drops these.
        imageUrl: item.images?.[0] ?? "",
      },
    };
  },
};
