"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";

// The code the manager types to approve. Once approved, refreshing lets the page guard move on.
export function PinResetCode({ code }: { code: string }) {
  const router = useRouter();
  const [isChecking, startCheck] = useTransition();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-2 rounded-lg bg-muted py-6">
        <p className="text-sm text-muted-foreground">Your code</p>
        <p className="text-5xl font-bold tracking-widest tabular-nums">{code}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        className="h-12 w-full text-base"
        disabled={isChecking}
        onClick={() => startCheck(() => router.refresh())}
      >
        {isChecking ? "Checking…" : "Check again"}
      </Button>
    </div>
  );
}
