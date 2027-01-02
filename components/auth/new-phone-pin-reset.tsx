"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { requestPinResetOnNewPhoneAction } from "@/actions/pin-reset.action";
import { NewPinForm, type NewPinFormValues } from "@/components/auth/new-pin-form";
import { PinResetCode } from "@/components/auth/pin-reset-code";
import { Card, CardContent } from "@/components/ui/card";
import { callAction } from "@/lib/core/call-action";

// Forgot PIN on a phone with no device token (docs/auth-flow.md 4.6). It shows a code for any
// username, so nobody can use it to find out who works here.
export function NewPhonePinReset({ token }: { token: string }) {
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);

  async function onSubmit({ username, pin, confirmPin }: NewPinFormValues) {
    const result = await callAction(requestPinResetOnNewPhoneAction({ token, username, pin, confirmPin }));
    if (result.ok) {
      setCode(result.data.code);
      return undefined;
    }
    // Link rotated, or this phone is already set up: let the page guard handle it.
    if (result.error.code === "NOT_FOUND" || result.error.code === "FORBIDDEN") {
      toast.error(result.error.message);
      router.refresh();
      return undefined;
    }
    return result;
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        {code ? (
          <>
            <p className="text-base text-muted-foreground">
              Keep this screen open and show the code to a manager or moderator. Once they approve, tap Check
              again and unlock with your new PIN. If they can&apos;t see your request, check your
              username and send it again.
            </p>
            <PinResetCode code={code} />
          </>
        ) : (
          <NewPinForm
            identity="username"
            submitLabel="Ask for approval"
            pendingLabel="Sending…"
            onSubmit={onSubmit}
          />
        )}
      </CardContent>
    </Card>
  );
}
