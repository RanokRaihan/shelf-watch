"use client";

import { useForm } from "@tanstack/react-form";
import type { ReactNode } from "react";

import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { toFormErrors, type ActionFailure } from "@/lib/core/action-result";
import { newPinFormSchema, type PinResetIdentity } from "@/lib/validations/pin-reset.validation";
import { PIN_LENGTH } from "@/lib/validations/register.validation";

export type NewPinFormValues = {
  username: string;
  password: string;
  pin: string;
  confirmPin: string;
};

type NewPinFormProps = {
  /** The extra field above the PINs, if any. */
  identity?: PinResetIdentity;
  submitLabel: string;
  pendingLabel: string;
  /** Returns a failure to show it in the form. */
  onSubmit: (values: NewPinFormValues) => Promise<ActionFailure | undefined>;
  children?: ReactNode;
};

const pinProps = {
  type: "password",
  revealable: true,
  inputMode: "numeric",
  pattern: "[0-9]*",
  autoComplete: "off",
  maxLength: PIN_LENGTH,
} as const;

// New PIN + Confirm PIN, shared by the three Forgot PIN flows (docs/auth-flow.md 4.6).
export function NewPinForm({
  identity,
  submitLabel,
  pendingLabel,
  onSubmit,
  children,
}: NewPinFormProps) {
  const defaultValues: NewPinFormValues = { username: "", password: "", pin: "", confirmPin: "" };

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: newPinFormSchema(identity),
      onSubmitAsync: async ({ value }) => {
        const failure = await onSubmit(value);
        return failure && toFormErrors(failure);
      },
    },
  });

  return (
    <form
      // POST, so a submit before hydration never puts secrets in the URL.
      method="post"
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
    >
      <FieldGroup>
        {identity === "username" && (
          <form.Field name="username">
            {(field) => (
              <TextField
                field={field}
                label="Username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            )}
          </form.Field>
        )}
        {identity === "password" && (
          <form.Field name="password">
            {(field) => (
              <TextField
                field={field}
                label="Password"
                type="password"
                revealable
                autoComplete="current-password"
              />
            )}
          </form.Field>
        )}
        <form.Field name="pin">
          {(field) => (
            <TextField
              field={field}
              label="New PIN"
              description={`${PIN_LENGTH} digits`}
              {...pinProps}
            />
          )}
        </form.Field>
        <form.Field
          name="confirmPin"
          validators={{
            onBlurListenTo: ["pin"],
            onBlur: ({ value, fieldApi }) =>
              value && value !== fieldApi.form.getFieldValue("pin")
                ? "PINs don't match"
                : undefined,
          }}
        >
          {(field) => <TextField field={field} label="Confirm new PIN" {...pinProps} />}
        </form.Field>
      </FieldGroup>

      <form.Subscribe
        selector={(state) => ({
          formError: state.errorMap.onSubmit,
          isSubmitting: state.isSubmitting,
        })}
      >
        {({ formError, isSubmitting }) => (
          <div className="flex flex-col gap-3">
            {typeof formError === "string" && (
              <FieldError role="alert" className="text-base">
                {formError}
              </FieldError>
            )}
            <Button type="submit" disabled={isSubmitting} className="h-12 w-full text-base">
              {isSubmitting ? pendingLabel : submitLabel}
            </Button>
            {children}
          </div>
        )}
      </form.Subscribe>
    </form>
  );
}
