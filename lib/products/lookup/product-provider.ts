import type { ProductSource } from "@/app/generated/prisma/client";

// Empty strings for anything the source doesn't have.
export type ProviderProduct = {
  name: string;
  brand: string;
  size: string;
  imageUrl: string;
};

// `source` is set when one provider covers several databases (Open Food Facts and its siblings).
export type ProviderResult =
  | { kind: "found"; product: ProviderProduct; source?: ProductSource }
  | { kind: "not-found" };

/** A third-party product database. `lookUp` throws on network or server errors. */
export type ProductProvider = {
  source: ProductSource;
  appliesTo?: (gtin: string) => boolean;
  isEnabled?: () => boolean;
  lookUp: (gtin: string, signal: AbortSignal) => Promise<ProviderResult>;
};

export const USER_AGENT = "ShelfWatch/0.1";
