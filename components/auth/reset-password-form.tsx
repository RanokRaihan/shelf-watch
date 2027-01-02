"use client";

import { useForm } from "@tanstack/react-form";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { resetPasswordAction } from "@/actions/password-reset.action";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { toFormErrors } from "@/lib/core/action-result";
import { callAction } from "@/lib/core/call-action";
import { newPasswordSchema } from "@/lib/validations/password-reset.validation";

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const form = useForm({
    defaultValues: { password: "", confirmPassword: "" },
    validators: {
      onSubmit: newPasswordSchema,
      onSubmitAsync: async ({ value }) => {
        const result = await callAction(resetPasswordAction({ ...value, token }));
        if (result.ok) {
          toast.success(result.message);
          // Its guard sends a trusted phone on to /unlock.
          router.replace("/sign-in");
          return undefined;
        }
        // The link was used or ran out meanwhile: the page shows how to get a new one.
        if (result.error.code === "CONFLICT") {
          toast.error(result.error.message);
          router.refresh();
          return undefined;
        }
        return toFormErrors(result);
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
      <Card>
        <CardContent>
          <FieldGroup>
            <form.Field name="password">
              {(field) => (
                <TextField
                  field={field}
                  label="New password"
                  type="password"
                  revealable
                  autoComplete="new-password"
                  description="At least 8 characters"
                  autoFocus
                />
              )}
            </form.Field>
            <form.Field
              name="confirmPassword"
              validators={{
                onBlurListenTo: ["password"],
                onBlur: ({ value, fieldApi }) =>
                  value && value !== fieldApi.form.getFieldValue("password")
                    ? "Passwords don't match"
                    : undefined,
              }}
            >
              {(field) => (
                <TextField
                  field={field}
                  label="Confirm password"
                  type="password"
                  revealable
                  autoComplete="new-password"
                />
              )}
            </form.Field>
          </FieldGroup>
        </CardContent>
      </Card>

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
              {isSubmitting ? "Saving…" : "Save password"}
            </Button>
          </div>
        )}
      </form.Subscribe>
    </form>
  );
}
