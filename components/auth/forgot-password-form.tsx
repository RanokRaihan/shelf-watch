"use client";

import { useForm } from "@tanstack/react-form";
import { useState } from "react";

import { requestPasswordResetAction } from "@/actions/password-reset.action";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { toFormErrors } from "@/lib/core/action-result";
import { callAction } from "@/lib/core/call-action";
import { forgotPasswordSchema } from "@/lib/validations/password-reset.validation";

// Shows the same answer whether or not the account exists (docs/auth-flow.md 4.8).
export function ForgotPasswordForm() {
  const [isSent, setIsSent] = useState(false);
  const form = useForm({
    defaultValues: { identifier: "" },
    validators: {
      onSubmit: forgotPasswordSchema,
      onSubmitAsync: async ({ value }) => {
        const result = await callAction(requestPasswordResetAction(value));
        if (!result.ok) return toFormErrors(result);
        setIsSent(true);
        return undefined;
      },
    },
  });

  if (isSent) {
    return (
      <Card role="status">
        <CardHeader>
          <CardTitle className="text-xl">Check your email</CardTitle>
          <CardDescription className="text-base">
            If an account matches and its email is verified, we sent a link. It works for 30
            minutes.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <form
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
          <form.Field name="identifier">
            {(field) => (
              <TextField
                field={field}
                label="Username or email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
              />
            )}
          </form.Field>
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
              {isSubmitting ? "Sending…" : "Email me a link"}
            </Button>
          </div>
        )}
      </form.Subscribe>
    </form>
  );
}
