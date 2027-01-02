"use client";

import { useForm } from "@tanstack/react-form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  changePhoneAction,
  confirmPhoneCodeAction,
  turnOffPullTextsAction,
  turnOnPullTextsAction,
} from "@/actions/pull-texts.action";
import { TextField } from "@/components/form/text-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toFormErrors, type ActionFailure } from "@/lib/core/action-result";
import { callAction } from "@/lib/core/call-action";
import { formatPhone } from "@/lib/format/phone";
import { PULL_TEXT_CONSENT } from "@/lib/sms/pull-text-consent";
import {
  changePhoneSchema,
  confirmPhoneCodeSchema,
} from "@/lib/validations/pull-texts.validation";

const LINK_CLASS = "font-medium text-foreground underline underline-offset-4";

type OnError = (message: string | null) => void;

// Field errors show in the form; anything else in the card. The refresh is for a card that's out of date.
function useFormFailure(onError: OnError) {
  const router = useRouter();
  return (failure: ActionFailure) => {
    const errors = toFormErrors(failure);
    if (!errors.form) return errors;
    onError(errors.form);
    router.refresh();
    return undefined;
  };
}

function CodeForm({ onError }: { onError: OnError }) {
  const onFailure = useFormFailure(onError);
  const form = useForm({
    defaultValues: { code: "" },
    validators: {
      onSubmit: confirmPhoneCodeSchema,
      onSubmitAsync: async ({ value }) => {
        onError(null);
        const result = await callAction(confirmPhoneCodeAction(value));
        // No result: manager access ran out and the action redirected.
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
                  id="phone-code"
                  label="Code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  readOnly={isSubmitting}
                  required
                />
              )}
            </form.Field>
            <Button type="submit" disabled={isSubmitting} className="h-12 w-full text-base">
              {isSubmitting ? "Checking…" : "Verify and turn on"}
            </Button>
          </>
        )}
      </form.Subscribe>
    </form>
  );
}

function PhoneForm({
  phone,
  onError,
  onDone,
}: {
  phone: string;
  onError: OnError;
  onDone: () => void;
}) {
  const onFailure = useFormFailure(onError);
  const form = useForm({
    defaultValues: { phone: phone ? formatPhone(phone) : "" },
    validators: {
      onSubmit: changePhoneSchema,
      onSubmitAsync: async ({ value }) => {
        onError(null);
        const result = await callAction(changePhoneAction(value));
        if (!result) return undefined;
        if (!result.ok) return onFailure(result);
        toast.success(result.message);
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
            <form.Field name="phone">
              {(field) => (
                <TextField
                  field={field}
                  id="own-phone"
                  label="Phone number"
                  description="This replaces the number on your account. Texts stay off until you turn them on and verify it."
                  type="tel"
                  autoComplete="tel"
                  readOnly={isSubmitting}
                  required
                />
              )}
            </form.Field>
            <div className="flex gap-3">
              <Button type="submit" disabled={isSubmitting} className="h-12 flex-1 text-base">
                {isSubmitting ? "Saving…" : "Save number"}
              </Button>
              {phone ? (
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

// Your own daily pull text. Nobody else can turn it on.
export function OwnPullTextCard({
  phone,
  on,
  isVerified,
  needsEmail,
  hasActiveCode,
  repliedStop,
  storeHasSendTime,
  restartHelp,
}: {
  phone: string;
  on: boolean;
  isVerified: boolean;
  needsEmail: boolean;
  hasActiveCode: boolean;
  repliedStop: boolean;
  storeHasSendTime: boolean;
  restartHelp: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isChanging, setIsChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const showPhoneForm = !phone || isChanging;

  function run(action: typeof turnOnPullTextsAction | typeof turnOffPullTextsAction) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result) return;
      if (result.ok) {
        toast.success(result.message);
      } else {
        setError(result.error.message);
        router.refresh();
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h2>Your daily pull text</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex items-start gap-4">
          <Switch
            id="own-pull-text"
            className="mt-0.5"
            checked={on}
            disabled={isPending || hasActiveCode || showPhoneForm || needsEmail}
            onCheckedChange={(next) => run(next ? turnOnPullTextsAction : turnOffPullTextsAction)}
          />
          <div className="flex flex-col gap-2">
            <Label htmlFor="own-pull-text" className="text-base leading-snug font-normal">
              {PULL_TEXT_CONSENT}
            </Label>
            <p className="text-sm text-muted-foreground">
              {/* New tab, so a waiting code isn't lost. */}
              <Link href="/privacy" target="_blank" className={LINK_CLASS}>
                Privacy Policy
              </Link>{" "}
              ·{" "}
              <Link href="/terms" target="_blank" className={LINK_CLASS}>
                Terms
              </Link>
            </p>
          </div>
        </div>

        {needsEmail ? (
          <p className="text-base">Verify your email above to turn on texts.</p>
        ) : null}

        {error ? (
          <p role="alert" className="text-base font-medium text-destructive">
            {error}
          </p>
        ) : null}

        {showPhoneForm ? (
          <PhoneForm phone={phone} onError={setError} onDone={() => setIsChanging(false)} />
        ) : (
          <>
            {hasActiveCode ? (
              <div className="flex flex-col gap-3">
                <p className="text-base">
                  Enter the code we texted to {formatPhone(phone)}. It works for 10 minutes.
                </p>
                <CodeForm onError={setError} />
                <div className="grid grid-cols-2 gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 text-base"
                    disabled={isPending || needsEmail}
                    onClick={() => run(turnOnPullTextsAction)}
                  >
                    Resend code
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 text-base"
                    disabled={isPending}
                    onClick={() => run(turnOffPullTextsAction)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-base font-medium">{formatPhone(phone)}</span>
                <span className="text-sm text-muted-foreground">
                  {isVerified ? "Verified" : "We'll text a code to check it's yours"}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-12 shrink-0 text-base"
                disabled={isPending}
                onClick={() => {
                  setError(null);
                  setIsChanging(true);
                }}
              >
                Change number
              </Button>
            </div>
          </>
        )}

        {on && repliedStop ? (
          <p className="text-sm text-muted-foreground">
            You replied STOP, so texts can&apos;t reach you. {restartHelp} to get them again.
          </p>
        ) : null}
        {on && !storeHasSendTime ? (
          <p className="text-sm text-muted-foreground">
            Your store has no send time yet, so no texts go out until a manager sets one.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
