import { z } from "zod";

export const OVERVIEW_RANGES = [7, 30] as const;

export type OverviewRange = (typeof OVERVIEW_RANGES)[number];

// `?range=30` on `/manage`; anything else is 7 days.
export const overviewRangeSchema = z
  .enum(["7", "30"])
  .catch("7")
  .transform((value) => Number(value) as OverviewRange);
