"use client";

import { useForm } from "@tanstack/react-form";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  changeEmailAction,
  sendEmailCodeAction,
  verifyEmailAction,
} from "@/actions/email-verification.action";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { toFormErrors, type ActionFailure } from "@/lib/core/action-result";
import {
  changeEmailSchema,
  verifyEmailSchema,
} from "@/lib/validations/email-verification.validation";
import { callAction } from "@/lib/core/call-action";

// Field errors show in the form. Anything else toasts and refreshes, since the card may be out of date.
function useFailure() {
  const router = useRouter();
  return (failure: ActionFailure) => {
    const errors = toFormErrors(failure);
    if (!errors.form) return errors;
    toast.error(errors.form);
    router.refresh();
    return undefined;
  };
}

function CodeForm() {
  const onFailure = useFailure();
  const form = useForm({
    defaultValues: { code: "" },
    validators: {
      onSubmit: verifyEmailSchema,
      onSubmitAsync: async ({ value }) => {
        const result = await callAction(verifyEmailAction(value));
        // No result: the session ended and the action redirected.
        if (!result) return undefined;
        if (!result.ok) return onFailure(result);
        toast.success(result.message);
        return undefined;
      },
    },
  });

  return (
    <form
      method="post"
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
    >
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <>
            <form.Field name="code">
              {(field) => (
                <TextField
                  field={field}
                  id="email-code"
                  label="Code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  readOnly={isSubmitting}
                  required
                />
              )}
            </form.Field>
            <Button type="submit" disabled={isSubmitting} className="h-12 w-full text-base">
              {isSubmitting ? "Checking…" : "Verify"}
            </Button>
          </>
        )}
      </form.Subscribe>
    </form>
  );
}

function SendCodeButton({ isResend }: { isResend: boolean }) {
  const onFailure = useFailure();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant={isResend ? "outline" : "default"}
      className="h-12 text-base"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await sendEmailCodeAction();
          if (!result) return;
          if (result.ok) toast.success(result.message);
          else onFailure(result);
        })
      }
    >
      {isPending ? "Sending…" : isResend ? "Resend code" : "Send code"}
    </Button>
  );
}

function ChangeEmailForm({ email, onDone }: { email: string | null; onDone: () => void }) {
  const onFailure = useFailure();
  const form = useForm({
    defaultValues: { email: email ?? "" },
    validators: {
      onSubmit: changeEmailSchema,
      onSubmitAsync: async ({ value }) => {
        const result = await callAction(changeEmailAction(value));
        if (!result) return undefined;
        if (!result.ok) return onFailure(result);
        if (result.data.sent) toast.success("Code sent. Check your email.");
        else toast.error("Email saved, but we couldn't send the code. Try again in a few minutes.");
        onDone();
        return undefined;
      },
    },
  });

  return (
    <form
      method="post"
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
    >
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <>
            <form.Field name="email">
              {(field) => (
                <TextField
                  field={field}
                  id="new-email"
                  label="Email"
                  type="email"
                  autoComplete="email"
                  readOnly={isSubmitting}
                  required
                />
              )}
            </form.Field>
            <div className="flex gap-3">
              <Button type="submit" disabled={isSubmitting} className="h-12 flex-1 text-base">
                {isSubmitting ? "Saving…" : "Save and send code"}
              </Button>
              {email ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSubmitting}
                  onClick={onDone}
                  className="h-12 text-base"
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </>
        )}
      </form.Subscribe>
    </form>
  );
}

export function EmailVerificationForm({
  email,
  hasActiveCode,
  canChangeEmail = true,
}: {
  email: string | null;
  hasActiveCode: boolean;
  canChangeEmail?: boolean;
}) {
  const [isChanging, setIsChanging] = useState(false);

  if (canChangeEmail && (!email || isChanging)) {
    return <ChangeEmailForm email={email} onDone={() => setIsChanging(false)} />;
  }

  return (
    <div className="flex flex-col gap-3">
      {hasActiveCode ? <CodeForm /> : null}
      <div className={canChangeEmail ? "grid grid-cols-2 gap-3" : "grid"}>
        <SendCodeButton isResend={hasActiveCode} />
        {canChangeEmail ? (
          <Button
            type="button"
            variant="outline"
            className="h-12 text-base"
            onClick={() => setIsChanging(true)}
          >
            Change email
          </Button>
        ) : null}
      </div>
    </div>
  );
}
