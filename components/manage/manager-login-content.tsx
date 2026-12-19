import { ForgotPasswordPanel } from "@/components/manage/forgot-password-panel";
import { ManagerLoginForm } from "@/components/manage/manager-login-form";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getEmailVerification } from "@/lib/auth/email-verification";
import { requireManagerLogin } from "@/lib/auth/session";
import { managerNextPath } from "@/lib/validations/manager-login.validation";

// Only a signed-in manager without current manager access gets here: no
// session goes to /unlock, colleagues to /pulls, and a manager who already
// has access to `next`. Render it inside Suspense (cacheComponents).
export async function ManagerLoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const next = managerNextPath((await searchParams).next);
  const { user } = await requireManagerLogin(next);
  const verification = await getEmailVerification(user.id);

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-xl">Confirm your password</CardTitle>
        <CardDescription className="text-base">
          Manager tools need your password. You&apos;ll stay unlocked for 15
          minutes.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <ManagerLoginForm next={next} />
        <ForgotPasswordPanel verification={verification} />
      </CardContent>
    </Card>
  );
}

export function ManagerLoginSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto flex w-full max-w-md flex-col gap-4 rounded-xl bg-card p-6"
    >
      <div className="h-7 w-52 animate-pulse rounded-md bg-muted" />
      <div className="h-5 w-full animate-pulse rounded-md bg-muted" />
      <div className="h-12 w-full animate-pulse rounded-lg bg-muted" />
      <div className="h-12 w-full animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
