"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { requestOwnPasswordResetAction } from "@/actions/password-reset.action";
import { EmailVerificationForm } from "@/components/manage/email-verification-form";
import { Button } from "@/components/ui/button";

// `verification` is null when the email is verified. The email can't be changed here:
// with only a PIN, that would let someone take over the password (docs/auth-flow.md 4.8).
export function ForgotPasswordPanel({
  verification,
}: {
  verification: { email: string | null; hasActiveCode: boolean } | null;
}) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isOpen) {
    return (
      <Button
        type="button"
        variant="link"
        className="h-12 self-center text-base"
        onClick={() => setIsOpen(true)}
      >
        Forgot password?
      </Button>
    );
  }

  if (!verification) return <SendLink />;

  const { email, hasActiveCode } = verification;
  if (!email) {
    return (
      <p className="text-base text-muted-foreground">
        Your account has no email, so we can&apos;t send a reset link. Contact ShelfWatch support.
      </p>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Verify your email first</h2>
      <p className="text-base wrap-anywhere text-muted-foreground">
        {hasActiveCode
          ? `Enter the code we sent to ${email}. It works for 15 minutes.`
          : `We'll send a code to ${email}. After that, you can get a reset link.`}
      </p>
      <EmailVerificationForm email={email} hasActiveCode={hasActiveCode} canChangeEmail={false} />
      <p className="text-sm text-muted-foreground">Wrong email? Contact ShelfWatch support.</p>
    </section>
  );
}

function SendLink() {
  const router = useRouter();
  const [isSent, setIsSent] = useState(false);
  const [isPending, startTransition] = useTransition();

  return (
    <section className="flex flex-col gap-3">
      <p role="status" className="text-base text-muted-foreground">
        {isSent
          ? "Check your email. The link works for 30 minutes."
          : "We'll email you a link to choose a new password."}
      </p>
      <Button
        type="button"
        variant="outline"
        className="h-12 w-full text-base"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            const result = await requestOwnPasswordResetAction();
            if (result.ok) {
              setIsSent(true);
              toast.success(result.message);
              return;
            }
            toast.error(result.error.message);
            router.refresh();
          })
        }
      >
        {isPending ? "Sending…" : isSent ? "Send another link" : "Email me a reset link"}
      </Button>
    </section>
  );
}
