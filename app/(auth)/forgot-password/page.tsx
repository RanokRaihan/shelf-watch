import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import {
  ForgotPasswordContent,
  ForgotPasswordSkeleton,
} from "@/components/auth/forgot-password-content";
import { ModeToggle } from "@/components/mode-toggle";

export const metadata: Metadata = {
  title: "Forgot password | ShelfWatch",
};

export default function ForgotPasswordPage() {
  return (
    <main className="flex-1 bg-muted/40">
      <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-5 py-6 sm:py-10">
        <header className="flex items-center justify-between">
          <Link
            href="/sign-in"
            aria-label="Back to sign in"
            className="inline-flex h-12 items-center gap-2 text-lg font-bold"
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
            ShelfWatch
          </Link>
          <ModeToggle />
        </header>

        <Suspense fallback={<ForgotPasswordSkeleton />}>
          <ForgotPasswordContent />
        </Suspense>
      </div>
    </main>
  );
}
