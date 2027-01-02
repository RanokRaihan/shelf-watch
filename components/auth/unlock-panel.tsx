"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  cancelPinResetAction,
  requestPinResetAction,
  resetPinWithPasswordAction,
} from "@/actions/pin-reset.action";
import { ForgetPhoneDialog } from "@/components/auth/forget-phone-dialog";
import { NewPinForm, type NewPinFormValues } from "@/components/auth/new-pin-form";
import { PinForm } from "@/components/auth/pin-form";
import { PinResetCode } from "@/components/auth/pin-reset-code";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { callAction } from "@/lib/core/call-action";
import { initials } from "@/lib/format/initials";

type UnlockPanelProps = {
  name: string;
  storeName: string;
  isManager: boolean;
  /** Set while a PIN reset from this phone waits for approval. */
  resetCode: string | null;
};

const LINK_CLASS = "h-11 text-base";

// The trusted phone's screens: PIN, Forgot PIN, and the code while a reset waits.
export function UnlockPanel({ name, storeName, isManager, resetCode }: UnlockPanelProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"pin" | "forgot" | "code">(resetCode ? "code" : "pin");
  const [isForgetOpen, setIsForgetOpen] = useState(false);
  const [isCancelling, startCancel] = useTransition();
  // The request was approved, rejected or ran out since.
  const view = mode === "code" && !resetCode ? "pin" : mode;

  async function onReset(values: NewPinFormValues) {
    const result = await callAction(
      isManager ? resetPinWithPasswordAction(values) : requestPinResetAction(values),
    );
    // No result: the PIN was saved and the action redirected to /pulls.
    if (!result) return undefined;
    if (result.ok) {
      setMode("code");
      return undefined;
    }
    // The phone isn't trusted anymore: re-render so /unlock shows the right screen.
    if (result.error.code === "FORBIDDEN") {
      toast.error(result.error.message);
      router.refresh();
      return undefined;
    }
    return result;
  }

  function onCancel() {
    startCancel(async () => {
      const result = await cancelPinResetAction();
      if (result.ok) {
        setMode("pin");
        return;
      }
      toast.error(result.error.message);
      router.refresh();
    });
  }

  const description = {
    pin: `Enter your PIN to open ${storeName}`,
    forgot: isManager
      ? "Use your password to set a new PIN."
      : "Choose a new PIN. It works once a manager or moderator approves it.",
    code: "Show this code to a manager or moderator. Once they approve, unlock with your new PIN.",
  }[view];

  return (
    <Card className="py-8">
      <CardHeader className="flex flex-col items-center gap-3 text-center">
        <div
          aria-hidden="true"
          className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-xl font-semibold text-primary"
        >
          {initials(name)}
        </div>
        <div className="flex flex-col gap-1">
          <CardTitle className="text-2xl">Hi, {name}</CardTitle>
          <CardDescription className="text-base">{description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {view === "pin" && (
          <>
            <PinForm />
            <div className="flex flex-col">
              <Button
                type="button"
                variant="link"
                className={LINK_CLASS}
                onClick={() => setMode(resetCode ? "code" : "forgot")}
              >
                {resetCode ? "Show my reset code" : "Forgot your PIN?"}
              </Button>
              <Button
                type="button"
                variant="link"
                className={LINK_CLASS}
                onClick={() => setIsForgetOpen(true)}
              >
                Not you? Forget this phone
              </Button>
            </div>
            <ForgetPhoneDialog open={isForgetOpen} onOpenChange={setIsForgetOpen} />
          </>
        )}

        {view === "forgot" && (
          <NewPinForm
            identity={isManager ? "password" : undefined}
            submitLabel={isManager ? "Save PIN" : "Ask for approval"}
            pendingLabel={isManager ? "Saving…" : "Sending…"}
            onSubmit={onReset}
          >
            <Button
              type="button"
              variant="link"
              className={LINK_CLASS}
              onClick={() => setMode("pin")}
            >
              I remember my PIN
            </Button>
          </NewPinForm>
        )}

        {view === "code" && resetCode && (
          <>
            <PinResetCode code={resetCode} />
            <div className="flex flex-col">
              <Button
                type="button"
                variant="link"
                className={LINK_CLASS}
                disabled={isCancelling}
                onClick={() => setMode("pin")}
              >
                I remember my PIN
              </Button>
              <Button
                type="button"
                variant="link"
                className={LINK_CLASS}
                disabled={isCancelling}
                onClick={onCancel}
              >
                {isCancelling ? "Cancelling…" : "Cancel request"}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
