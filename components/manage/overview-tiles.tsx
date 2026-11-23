import Link from "next/link";

import { Card } from "@/components/ui/card";
import { countOverviewBuckets } from "@/lib/overview/overview-stats";
import { countPendingEditRequests } from "@/lib/products/edit-requests";
import { todayIn } from "@/lib/pulls/pull-dates";
import { countPendingMembers } from "@/lib/store/members";
import { cn } from "@/lib/utils";

function Tile({
  href,
  label,
  count,
  urgent,
}: {
  href: string;
  label: string;
  count: number;
  urgent?: boolean;
}) {
  return (
    <Link href={href} className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
      <Card size="sm" className="h-full px-4 transition-colors hover:bg-muted/50">
        <span
          className={cn(
            "text-3xl font-semibold tabular-nums",
            count === 0 && "text-muted-foreground",
            urgent && count > 0 && "text-destructive",
          )}
        >
          {count}
        </span>
        <span className="text-sm text-muted-foreground">{label}</span>
      </Card>
    </Link>
  );
}

// What needs the manager now. Each tile opens the page where it gets done.
export async function OverviewTiles({ storeId, timezone }: { storeId: string; timezone: string }) {
  const [buckets, members, requests] = await Promise.all([
    countOverviewBuckets(storeId, todayIn(timezone)),
    countPendingMembers(storeId),
    countPendingEditRequests(storeId),
  ]);

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile href="/pulls/previous" label="Overdue" count={buckets.previous} urgent />
      <Tile href="/pulls" label="Due today" count={buckets.today} />
      <Tile href="/manage/members" label="Join requests" count={members} />
      <Tile href="/manage/products/requests" label="Product fixes" count={requests} />
    </div>
  );
}

export function OverviewTilesSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-[86px] animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  );
}
