"use client";

import { ErrorState } from "@/components/layout/error-state";
import { ModeToggle } from "@/components/mode-toggle";

// Same shell as /unlock and /pending.
export default function AuthError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="flex flex-1 flex-col bg-muted/40">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-6 sm:py-10">
        <header className="flex items-center justify-between">
          <span className="inline-flex h-12 items-center text-lg font-bold">ShelfWatch</span>
          <ModeToggle />
        </header>
        <div className="flex flex-1 flex-col justify-center pb-[10vh]">
          <ErrorState error={error} retry={retry} />
        </div>
      </div>
    </main>
  );
}
