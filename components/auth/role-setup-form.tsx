"use client";

import { useForm } from "@tanstack/react-form";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { finishRoleSetupAction } from "@/actions/role-setup.action";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { FieldError, FieldGroup } from "@/components/ui/field";
import { toFormErrors } from "@/lib/core/action-result";
import { callAction } from "@/lib/core/call-action";
import { roleSetupSchema } from "@/lib/validations/role-setup.validation";

export function RoleSetupForm() {
  const router = useRouter();
  const form = useForm({
    defaultValues: { email: "", password: "", confirmPassword: "" },
    validators: {
      onSubmit: roleSetupSchema,
      onSubmitAsync: async ({ value }) => {
        const result = await callAction(finishRoleSetupAction(value));
        // No result: the session ended and the action redirected.
        if (!result) return undefined;
        if (result.ok) {
          toast.success(result.message);
          router.replace("/manage");
          return undefined;
        }
        // Cancelled meanwhile: the page guard goes to /pulls. A taken email has a field error instead.
        if (result.error.code === "CONFLICT" && !result.error.fieldErrors) {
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
      <FieldGroup>
        <form.Field name="email">
          {(field) => (
            <TextField
              field={field}
              label="Email"
              type="email"
              autoComplete="email"
              description="We'll send a code to verify it"
            />
          )}
        </form.Field>
        <form.Field name="password">
          {(field) => (
            <TextField
              field={field}
              label="Password"
              type="password"
              revealable
              autoComplete="new-password"
              description="At least 8 characters"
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
              {isSubmitting ? "Saving…" : "Start new role"}
            </Button>
          </div>
        )}
      </form.Subscribe>
    </form>
  );
}
