"use client";

import { useForm } from "@tanstack/react-form";

import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { pullQuantityFormSchema } from "@/lib/validations/pulls.validation";

type PullQuantityFormProps = {
  itemId: string;
  onSave: (quantity: number) => void;
  onCancel: () => void;
};

// Starts empty, so nobody records 1 without counting.
export function PullQuantityForm({ itemId, onSave, onCancel }: PullQuantityFormProps) {
  const form = useForm({
    defaultValues: { quantity: "" },
    validators: { onSubmit: pullQuantityFormSchema },
    onSubmit: ({ value }) => onSave(Number(value.quantity)),
  });

  return (
    <form
      method="post"
      noValidate
      className="flex w-full flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
    >
      <form.Field name="quantity">
        {(field) => (
          <TextField
            field={field}
            id={`quantity-${itemId}`}
            label="How many did you pull?"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            autoFocus
            required
          />
        )}
      </form.Field>
      <div className="grid grid-cols-2 gap-3">
        <Button type="submit" className="h-12 text-base">
          Save
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} className="h-12 text-base">
          Cancel
        </Button>
      </div>
    </form>
  );
}
