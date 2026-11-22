import {
  OverviewSection,
  OverviewSectionSkeleton,
  Stat,
} from "@/components/manage/overview-section";
import { Card, CardContent } from "@/components/ui/card";
import { getCatalogHealth } from "@/lib/overview/overview-stats";

// The store's products and the gaps in their details.
export async function OverviewCatalog({ storeId }: { storeId: string }) {
  const { total, noLocation, noName } = await getCatalogHealth(storeId);

  return (
    <OverviewSection title="Products">
      <Card>
        <CardContent className="grid grid-cols-3 gap-4">
          <Stat label="In your store" value={total} />
          <Stat
            label="No location"
            value={noLocation}
            className={noLocation === 0 ? "text-muted-foreground" : undefined}
          />
          <Stat
            label="No name"
            value={noName}
            className={noName === 0 ? "text-muted-foreground" : undefined}
          />
        </CardContent>
      </Card>
    </OverviewSection>
  );
}

export function OverviewCatalogSkeleton() {
  return <OverviewSectionSkeleton className="h-24" />;
}
