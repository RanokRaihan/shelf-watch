"use client";

import { useForm } from "@tanstack/react-form";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { updateStoreProductAction } from "@/actions/product-edit.action";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { toFormErrors } from "@/lib/core/action-result";
import {
  ITEM_NUMBER_MAX,
  storeProductFieldsSchema,
  type StoreProductFieldsValues,
} from "@/lib/validations/product-edit.validation";
import { callAction } from "@/lib/core/call-action";
import { LOCATION_PART_MAX, PRODUCT_NAME_MAX } from "@/lib/validations/scan.validation";

type ProductEditFormProps = {
  gtin: string;
  requestId?: string;
  defaultValues: StoreProductFieldsValues;
  defaultLeadDays: number;
  doneHref: string;
};

export function ProductEditForm({
  gtin,
  requestId,
  defaultValues,
  defaultLeadDays,
  doneHref,
}: ProductEditFormProps) {
  const router = useRouter();
  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: storeProductFieldsSchema,
      onSubmitAsync: async ({ value }) => {
        const result = await callAction(updateStoreProductAction({ ...value, gtin, requestId }));
        // No result: manager access ran out and the action redirected.
        if (!result) return undefined;
        if (!result.ok) return toFormErrors(result);
        toast.success(result.message);
        router.replace(doneHref);
        return undefined;
      },
    },
  });

  return (
    <form
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
    >
      <form.Field name="name">
        {(field) => (
          <TextField
            field={field}
            label="Product name"
            required
            maxLength={PRODUCT_NAME_MAX}
            autoComplete="off"
          />
        )}
      </form.Field>
      <form.Field name="itemNumber">
        {(field) => (
          <TextField
            field={field}
            label="Item number (optional)"
            maxLength={ITEM_NUMBER_MAX}
            autoComplete="off"
          />
        )}
      </form.Field>
      <div className="grid grid-cols-3 gap-3">
        <form.Field name="aisle">
          {(field) => (
            <TextField field={field} label="Aisle" maxLength={LOCATION_PART_MAX} autoComplete="off" />
          )}
        </form.Field>
        <form.Field name="section">
          {(field) => (
            <TextField field={field} label="Section" maxLength={LOCATION_PART_MAX} autoComplete="off" />
          )}
        </form.Field>
        <form.Field name="shelf">
          {(field) => (
            <TextField field={field} label="Shelf" maxLength={LOCATION_PART_MAX} autoComplete="off" />
          )}
        </form.Field>
      </div>
      <form.Field name="leadDays">
        {(field) => (
          <TextField
            field={field}
            label="Days before expiry to pull (optional)"
            description={`Leave empty to use the store default (${defaultLeadDays} days).`}
            inputMode="numeric"
            maxLength={3}
            autoComplete="off"
          />
        )}
      </form.Field>

      <form.Subscribe
        selector={(state) => ({
          formError: state.errorMap.onSubmit,
          isSubmitting: state.isSubmitting,
        })}
      >
        {({ formError, isSubmitting }) => (
          <>
            {typeof formError === "string" && (
              <FieldError className="text-base">{formError}</FieldError>
            )}
            <Button type="submit" disabled={isSubmitting} className="h-12 w-full text-base">
              {isSubmitting ? "Saving…" : requestId ? "Save and approve" : "Save"}
            </Button>
          </>
        )}
      </form.Subscribe>
    </form>
  );
}
