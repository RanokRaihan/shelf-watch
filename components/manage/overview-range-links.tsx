import Link from "next/link";

import { cn } from "@/lib/utils";
import { OVERVIEW_RANGES, type OverviewRange } from "@/lib/validations/overview.validation";

// 7 or 30 days, as links so the range survives refresh and back.
export function OverviewRangeLinks({ range }: { range: OverviewRange }) {
  return (
    <nav aria-label="Time range" className="flex rounded-lg bg-muted p-0.5">
      {OVERVIEW_RANGES.map((option) => (
        <Link
          key={option}
          href={option === 7 ? "/manage" : `/manage?range=${option}`}
          scroll={false}
          aria-current={option === range ? "page" : undefined}
          className={cn(
            "inline-flex h-7 items-center rounded-md px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
            option === range
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option} days
        </Link>
      ))}
    </nav>
  );
}
