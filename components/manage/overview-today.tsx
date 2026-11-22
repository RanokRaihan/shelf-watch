import { OverviewSection, OverviewSectionSkeleton } from "@/components/manage/overview-section";
import { Card, CardContent } from "@/components/ui/card";
import { getTodayProgress } from "@/lib/overview/overview-stats";

// Today's walk: handled versus still due (overdue included).
export async function OverviewToday({ storeId, timezone }: { storeId: string; timezone: string }) {
  const { pulled, skipped, left } = await getTodayProgress(storeId, timezone);
  const handled = pulled + skipped;
  const total = handled + left;

  return (
    <OverviewSection title="Today">
      <Card>
        <CardContent className="flex flex-col gap-3">
          {total === 0 ? (
            <p className="text-base text-muted-foreground">Nothing due today.</p>
          ) : (
            <>
              <p className="text-base">
                <span className="font-semibold tabular-nums">{handled}</span> of{" "}
                <span className="tabular-nums">{total}</span> handled
              </p>
              <div
                role="progressbar"
                aria-label="Today's pulls handled"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={handled}
                className="h-2 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(handled / total) * 100}%` }}
                />
              </div>
              <p className="text-sm text-muted-foreground tabular-nums">
                {pulled} pulled · {skipped} skipped · {left} left
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </OverviewSection>
  );
}

export function OverviewTodaySkeleton() {
  return <OverviewSectionSkeleton className="h-28" />;
}
