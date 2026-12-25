import { Suspense } from "react";

import {
  OverviewActivity,
  OverviewActivitySkeleton,
} from "@/components/manage/overview-activity";
import { OverviewCatalog, OverviewCatalogSkeleton } from "@/components/manage/overview-catalog";
import { OverviewTiles, OverviewTilesSkeleton } from "@/components/manage/overview-tiles";
import { OverviewToday, OverviewTodaySkeleton } from "@/components/manage/overview-today";
import {
  OverviewUpcoming,
  OverviewUpcomingSkeleton,
} from "@/components/manage/overview-upcoming";
import { requirePermission } from "@/lib/auth/session";
import { formatDay } from "@/lib/format/calendar-day";
import { greetingFor, hourIn } from "@/lib/format/greeting";
import { todayIn } from "@/lib/pulls/pull-dates";
import { overviewRangeSchema } from "@/lib/validations/overview.validation";

// `/manage`: the guard, then each section streams in its own Suspense. Render it inside Suspense.
export async function OverviewContent({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  const { user } = await requirePermission("manage.open");
  const range = overviewRangeSchema.parse((await searchParams).range);
  const { storeId } = user;
  const { timezone } = user.store;

  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-base text-muted-foreground">{greetingFor(hourIn(timezone))},</p>
        <h1 className="text-3xl font-bold tracking-tight break-words">{user.name}</h1>
        <p className="text-base text-muted-foreground">
          {user.store.name} · {formatDay(todayIn(timezone))}
        </p>
      </div>
      <Suspense fallback={<OverviewTilesSkeleton />}>
        <OverviewTiles storeId={storeId} timezone={timezone} />
      </Suspense>
      <Suspense fallback={<OverviewTodaySkeleton />}>
        <OverviewToday storeId={storeId} timezone={timezone} />
      </Suspense>
      <Suspense fallback={<OverviewUpcomingSkeleton />}>
        <OverviewUpcoming storeId={storeId} timezone={timezone} />
      </Suspense>
      <Suspense key={range} fallback={<OverviewActivitySkeleton />}>
        <OverviewActivity storeId={storeId} timezone={timezone} actorId={user.id} range={range} />
      </Suspense>
      <Suspense fallback={<OverviewCatalogSkeleton />}>
        <OverviewCatalog storeId={storeId} />
      </Suspense>
    </>
  );
}

export function OverviewSkeleton() {
  return (
    <>
      <div className="flex flex-col gap-2" aria-hidden="true">
        <div className="h-6 w-32 animate-pulse rounded-md bg-muted" />
        <div className="h-9 w-48 animate-pulse rounded-md bg-muted" />
        <div className="h-6 w-64 animate-pulse rounded-md bg-muted" />
      </div>
      <OverviewTilesSkeleton />
      <OverviewTodaySkeleton />
      <OverviewUpcomingSkeleton />
    </>
  );
}
