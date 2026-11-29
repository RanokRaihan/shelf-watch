import { z } from "zod";

export const PRODUCT_FILTERS = ["all", "no-location", "no-name"] as const;

export type ProductFilter = (typeof PRODUCT_FILTERS)[number];

// `?q=&filter=` on `/manage/products`. Bad values fall back instead of erroring.
export const productListQuerySchema = z.object({
  q: z
    .string()
    .catch("")
    .transform((value) => value.trim().slice(0, 100)),
  filter: z.enum(PRODUCT_FILTERS).catch("all"),
});

export type ProductListQuery = z.output<typeof productListQuerySchema>;
