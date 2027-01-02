"use client";

import { RotateCw } from "lucide-react";
import { catchError, type ErrorInfo } from "next/error";

import { Button } from "@/components/ui/button";

function SectionErrorFallback({ label }: { label: string }, { retry }: ErrorInfo) {
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-11 text-base"
      aria-label={`${label} didn't load. Try again`}
      onClick={() => retry()}
    >
      <RotateCw data-icon="inline-start" aria-hidden="true" />
      Try again
    </Button>
  );
}

/** Keeps a failed piece of a layout from replacing the whole page with an error screen. */
export const SectionErrorBoundary = catchError(SectionErrorFallback);
