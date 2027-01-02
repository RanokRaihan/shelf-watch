"use client";

import { useForm } from "@tanstack/react-form";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { requestProductEditAction } from "@/actions/product-edit.action";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { toFormErrors } from "@/lib/core/action-result";
import {
  EDIT_NOTE_MAX,
  editRequestFieldsSchema,
  type EditRequestFieldsValues,
} from "@/lib/validations/product-edit.validation";
import { callAction } from "@/lib/core/call-action";
import { PRODUCT_NAME_MAX } from "@/lib/validations/scan.validation";

export function SuggestEditForm({ gtin, currentName }: { gtin: string; currentName: string }) {
  const router = useRouter();
  const defaultValues: EditRequestFieldsValues = { proposedName: "", note: "" };

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: editRequestFieldsSchema,
      onSubmitAsync: async ({ value }) => {
        const result = await callAction(requestProductEditAction({ ...value, gtin }));
        if (!result.ok) return toFormErrors(result);
        toast.success(result.message);
        router.replace("/scan");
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
      <form.Field name="proposedName">
        {(field) => (
          <TextField
            field={field}
            label="Correct name"
            placeholder={currentName}
            maxLength={PRODUCT_NAME_MAX}
            autoComplete="off"
          />
        )}
      </form.Field>
      <form.Field name="note">
        {(field) => (
          <TextField
            field={field}
            label="Note (optional)"
            placeholder="Wrong size, wrong brand…"
            maxLength={EDIT_NOTE_MAX}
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
              {isSubmitting ? "Sending…" : "Send suggestion"}
            </Button>
          </>
        )}
      </form.Subscribe>
    </form>
  );
}
