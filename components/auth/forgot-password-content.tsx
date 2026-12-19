import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { allowAnyone } from "@/lib/auth/session";

// Open to guests and signed-in people. Render inside Suspense.
export async function ForgotPasswordContent() {
  await allowAnyone();

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">Forgot password</h1>
        <p className="text-base text-muted-foreground">
          We&apos;ll email you a link to choose a new one.
        </p>
      </div>

      <ForgotPasswordForm />

      <p className="text-base text-muted-foreground">
        No email? On a phone you already use, unlock with your PIN, open Manage store and tap
        Forgot password.
      </p>
    </>
  );
}

export function ForgotPasswordSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      <div className="h-9 w-56 animate-pulse rounded-md bg-muted" />
      <div className="h-6 w-72 animate-pulse rounded-md bg-muted" />
      <div className="mt-4 h-40 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
