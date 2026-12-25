import type { Metadata } from "next";
import { Suspense } from "react";

import {
  ResetPasswordContent,
  ResetPasswordSkeleton,
} from "@/components/auth/reset-password-content";
import { ModeToggle } from "@/components/mode-toggle";

export const metadata: Metadata = {
  title: "Reset password | ShelfWatch",
  // The URL holds the token, so it must not leak to other sites or search engines.
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage({ params }: PageProps<"/reset-password/[token]">) {
  return (
    <main className="flex-1 bg-muted/40">
      <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-5 py-6 sm:py-10">
        <header className="flex items-center justify-between">
          <span className="inline-flex h-12 items-center text-lg font-bold">ShelfWatch</span>
          <ModeToggle />
        </header>

        <Suspense fallback={<ResetPasswordSkeleton />}>
          <ResetPasswordContent params={params} />
        </Suspense>
      </div>
    </main>
  );
}
