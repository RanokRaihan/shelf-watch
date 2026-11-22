import Link from "next/link";

import { BarList } from "@/components/manage/bar-chart";
import { OverviewSection, OverviewSectionSkeleton } from "@/components/manage/overview-section";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatDay, formatDayLabel } from "@/lib/format/calendar-day";
import { getUpcomingLoad } from "@/lib/overview/overview-stats";

// How many pulls land on each of the next 7 days.
export async function OverviewUpcoming({ storeId, timezone }: { storeId: string; timezone: string }) {
  const days = await getUpcomingLoad(storeId, timezone);
  const total = days.reduce((sum, day) => sum + day.count, 0);

  return (
    <OverviewSection
      title="Next 7 days"
      action={
        <Link href="/pulls/upcoming" className={buttonVariants({ variant: "ghost" })}>
          See all
        </Link>
      }
    >
      <Card>
        <CardContent>
          {total === 0 ? (
            <p className="text-base text-muted-foreground">No pull dates in the next 7 days.</p>
          ) : (
            <BarList
              caption="Pull items due on each of the next 7 days"
              items={days.map((day) => ({
                key: day.day,
                label: formatDayLabel(day.day, "weekday"),
                value: day.count,
                title: `${formatDay(day.day)}: ${day.count} due`,
              }))}
            />
          )}
        </CardContent>
      </Card>
    </OverviewSection>
  );
}

export function OverviewUpcomingSkeleton() {
  return <OverviewSectionSkeleton className="h-52" />;
}
