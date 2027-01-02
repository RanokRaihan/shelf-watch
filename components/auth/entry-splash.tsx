import { ScanBarcode } from "lucide-react";

import { BarcodeBars } from "@/components/layout/barcode-bars";
import { cn } from "@/lib/utils";

export function EntrySplash({ className }: { className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-6 bg-background px-5 pb-[10vh] text-foreground",
        className,
      )}
    >
      <span className="sr-only">Loading</span>
      <span className="inline-flex items-center gap-2 text-3xl font-extrabold tracking-tight">
        <ScanBarcode className="size-8" aria-hidden="true" />
        ShelfWatch
      </span>
      <div
        className="relative h-20 w-64 overflow-hidden text-foreground/20"
        aria-hidden="true"
      >
        <BarcodeBars />
        <span className="absolute inset-0 animate-scan-sweep border-r-4 border-primary motion-reduce:-translate-x-1/2 motion-reduce:animate-none" />
      </div>
    </div>
  );
}
