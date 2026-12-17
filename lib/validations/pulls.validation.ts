import { z } from "zod";

export const PULL_QUANTITY_MAX = 9999;

const QUANTITY_MESSAGE = `Enter a whole number from 1 to ${PULL_QUANTITY_MAX}`;

export const pullQuantitySchema = z
  .number(QUANTITY_MESSAGE)
  .int(QUANTITY_MESSAGE)
  .min(1, QUANTITY_MESSAGE)
  .max(PULL_QUANTITY_MAX, QUANTITY_MESSAGE);

// The form holds what was typed; the action takes the number.
export const pullQuantityFormSchema = z.object({
  quantity: z
    .string()
    .trim()
    .regex(/^\d+$/, { error: QUANTITY_MESSAGE, abort: true })
    .refine((value) => pullQuantitySchema.safeParse(Number(value)).success, QUANTITY_MESSAGE),
});

const pullItemId = z.string().min(1).max(64);

// The store comes from the session, never from here.
export const markPullItemSchema = z.discriminatedUnion("status", [
  z.object({ id: pullItemId, status: z.literal("PULLED"), quantity: pullQuantitySchema }),
  z.object({ id: pullItemId, status: z.literal("SKIPPED") }),
]);

export const deletePullItemSchema = z.object({ id: pullItemId });

export const undoPullItemSchema = z.object({ id: pullItemId });
