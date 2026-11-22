import { z } from "zod";

import {
  gtinSchema,
  LOCATION_PART_MAX,
  optionalText,
  PRODUCT_NAME_MAX,
  productNameSchema,
} from "@/lib/validations/scan.validation";

export const ITEM_NUMBER_MAX = 30;
export const LEAD_DAYS_MAX = 365;
export const EDIT_NOTE_MAX = 200;

export const storeProductFieldsSchema = z.object({
  name: productNameSchema,
  itemNumber: optionalText("Item number", ITEM_NUMBER_MAX),
  aisle: optionalText("Aisle", LOCATION_PART_MAX),
  section: optionalText("Section", LOCATION_PART_MAX),
  shelf: optionalText("Shelf", LOCATION_PART_MAX),
  leadDays: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || (/^\d{1,3}$/.test(value) && +value >= 1 && +value <= LEAD_DAYS_MAX),
      `Enter a number of days from 1 to ${LEAD_DAYS_MAX}`,
    ),
});

export type StoreProductFieldsValues = z.input<typeof storeProductFieldsSchema>;

export const updateStoreProductSchema = storeProductFieldsSchema.extend({
  gtin: gtinSchema,
  requestId: z.string().optional(),
});

export type UpdateStoreProductValues = z.output<typeof updateStoreProductSchema>;

const editRequestFields = z.object({
  proposedName: z
    .string()
    .trim()
    .max(PRODUCT_NAME_MAX, `Name must be ${PRODUCT_NAME_MAX} characters or fewer`)
    .refine((value) => !/^\d+$/.test(value), "The name can't be only numbers"),
  note: optionalText("Note", EDIT_NOTE_MAX),
});

// Zod can't extend a refined object, so the refine is added to each schema.
function needsNameOrNote<T extends z.ZodType<{ proposedName: string; note: string }>>(schema: T) {
  return schema.refine(({ proposedName, note }) => proposedName !== "" || note !== "", {
    error: "Enter the correct name or a note",
    path: ["proposedName"],
  });
}

export const editRequestFieldsSchema = needsNameOrNote(editRequestFields);

export type EditRequestFieldsValues = z.input<typeof editRequestFieldsSchema>;

export const requestProductEditSchema = needsNameOrNote(editRequestFields.extend({ gtin: gtinSchema }));

export type RequestProductEditValues = z.output<typeof requestProductEditSchema>;

export const editRequestActionSchema = z.object({ requestId: z.string().min(1) });
