"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

export function PrintButton() {
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-12 gap-2 px-3 text-base"
      onClick={() => window.print()}
    >
      <Printer aria-hidden="true" className="size-5" />
      Print
    </Button>
  );
}
