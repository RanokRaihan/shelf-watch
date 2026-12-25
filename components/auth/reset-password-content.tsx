import Link from "next/link";

import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isResetLinkActive } from "@/lib/auth/password-reset";
import { allowAnyone } from "@/lib/auth/session";

// Open to guests and signed-in people; the token is what grants access. Render inside Suspense.
export async function ResetPasswordContent({ params }: { params: Promise<{ token: string }> }) {
  await allowAnyone();
  const { token } = await params;

  if (!(await isResetLinkActive(token))) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">This link doesn&apos;t work anymore</CardTitle>
          <CardDescription className="text-base">
            Reset links work once, for 30 minutes, and a new link replaces the old one.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/forgot-password"
            className="text-base font-medium underline underline-offset-4"
          >
            Get a new link
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">Choose a new password</h1>
        <p className="text-base text-muted-foreground">
          You&apos;ll be signed out everywhere. Your PIN stays the same.
        </p>
      </div>
      <ResetPasswordForm token={token} />
    </>
  );
}

export function ResetPasswordSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      <div className="h-9 w-72 animate-pulse rounded-md bg-muted" />
      <div className="h-6 w-64 animate-pulse rounded-md bg-muted" />
      <div className="mt-4 h-64 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
