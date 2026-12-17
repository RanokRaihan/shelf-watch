import Link from "next/link";

import { StackedColumns } from "@/components/manage/bar-chart";
import {
  MemberAvatar,
  memberHref,
  ROW_CLASS,
  ROW_LINK_CLASS,
  RowChevron,
} from "@/components/manage/member-row";
import { OverviewRangeLinks } from "@/components/manage/overview-range-links";
import {
  OverviewSection,
  OverviewSectionSkeleton,
  Stat,
} from "@/components/manage/overview-section";
import { Card, CardContent } from "@/components/ui/card";
import { formatDay, formatDayLabel } from "@/lib/format/calendar-day";
import { timeAgo } from "@/lib/format/relative-time";
import { getActivity, type Activity } from "@/lib/overview/overview-stats";
import { cn } from "@/lib/utils";
import type { OverviewRange } from "@/lib/validations/overview.validation";

const SERIES = [
  { key: "pulled", label: "Pulled", className: "bg-primary" },
  { key: "skipped", label: "Skipped", className: "bg-primary/40" },
];

function ActivityTotals({ activity }: { activity: Activity }) {
  const { totals, onTimeRate } = activity;
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
      <Stat label="Added" value={totals.added} />
      <Stat label="Pulled" value={totals.pulled} />
      <Stat label="Units pulled" value={totals.units} />
      <Stat label="Skipped" value={totals.skipped} />
      <Stat
        label="On time"
        value={onTimeRate === null ? "–" : `${Math.round(onTimeRate * 100)}%`}
        className={onTimeRate === null ? "text-muted-foreground" : undefined}
      />
    </div>
  );
}

function TeamList({ activity, actorId }: { activity: Activity; actorId: string }) {
  const now = new Date();
  return (
    <Card className="py-0">
      <ul className="divide-y">
        {activity.team.map((member) => (
          <li key={member.id} className={cn(ROW_CLASS, "flex min-h-12 items-center gap-3 px-4 py-3")}>
            <MemberAvatar name={member.name} className="hidden sm:flex" />
            <div className="flex min-w-0 flex-1 flex-col">
              <Link
                href={memberHref(member.id)}
                className={cn(ROW_LINK_CLASS, "truncate text-base font-medium")}
              >
                {member.name}
                {member.id === actorId ? (
                  <span className="font-normal text-muted-foreground"> (you)</span>
                ) : null}
              </Link>
              <p className="truncate text-sm text-muted-foreground">
                {member.lastActiveAt ? `Active ${timeAgo(member.lastActiveAt, now)}` : "No activity yet"}
              </p>
            </div>
            <dl className="flex shrink-0 gap-3 text-right text-sm">
              {(["added", "pulled", "skipped"] as const).map((key) => (
                <div key={key} className="flex w-12 flex-col-reverse">
                  <dt className="text-xs text-muted-foreground capitalize">{key}</dt>
                  <dd className="font-medium tabular-nums">{member[key]}</dd>
                </div>
              ))}
            </dl>
            <RowChevron />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function TopProducts({ activity, range }: { activity: Activity; range: OverviewRange }) {
  if (activity.topProducts.length === 0) {
    return (
      <Card>
        <CardContent>
          <p className="text-base text-muted-foreground">Nothing pulled in the last {range} days.</p>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card className="py-0">
      <ol className="divide-y">
        {activity.topProducts.map((product) => (
          <li key={product.gtin} className={cn(ROW_CLASS, "flex min-h-12 items-center gap-3 px-4 py-3")}>
            <Link
              href={`/manage/products/${product.gtin}`}
              className={cn(ROW_LINK_CLASS, "min-w-0 flex-1 truncate text-base font-medium")}
            >
              {product.name}
            </Link>
            <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
              {product.count} pulled
            </span>
            <RowChevron />
          </li>
        ))}
      </ol>
    </Card>
  );
}

// Last 7 or 30 days: totals, daily chart, team and most pulled products.
export async function OverviewActivity({
  storeId,
  timezone,
  actorId,
  range,
}: {
  storeId: string;
  timezone: string;
  actorId: string;
  range: OverviewRange;
}) {
  const activity = await getActivity(storeId, timezone, range);
  const empty = activity.totals.added + activity.totals.pulled + activity.totals.skipped === 0;

  return (
    <>
      <OverviewSection title={`Last ${range} days`} action={<OverviewRangeLinks range={range} />}>
        <Card>
          <CardContent className="flex flex-col gap-6">
            {empty ? (
              <p className="text-base text-muted-foreground">
                No pull activity yet. Scan a product to get started.
              </p>
            ) : (
              <>
                <ActivityTotals activity={activity} />
                <StackedColumns
                  caption={`Items pulled and skipped each day, last ${range} days`}
                  series={SERIES}
                  items={activity.days.map((day) => ({
                    key: day.day,
                    label: formatDayLabel(day.day, "short"),
                    title: `${formatDay(day.day)}: ${day.pulled} pulled, ${day.skipped} skipped, ${day.added} added`,
                    values: [day.pulled, day.skipped],
                  }))}
                />
              </>
            )}
          </CardContent>
        </Card>
      </OverviewSection>
      <OverviewSection title="Team">
        <TeamList activity={activity} actorId={actorId} />
      </OverviewSection>
      <OverviewSection title="Most pulled">
        <TopProducts activity={activity} range={range} />
      </OverviewSection>
    </>
  );
}

export function OverviewActivitySkeleton() {
  return (
    <>
      <OverviewSectionSkeleton className="h-64" />
      <OverviewSectionSkeleton className="h-40" />
      <OverviewSectionSkeleton className="h-40" />
    </>
  );
}
