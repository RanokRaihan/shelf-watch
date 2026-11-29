import Link from "next/link";

import {
  OverviewSection,
  OverviewSectionSkeleton,
  Stat,
} from "@/components/manage/overview-section";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCatalogHealth } from "@/lib/overview/overview-stats";
import { cn } from "@/lib/utils";

function StatLink({ href, label, value }: { href: string; label: string; value: number }) {
  return (
    <Link
      href={href}
      className="rounded-lg px-4 py-3 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <Stat label={label} value={value} className={cn(value === 0 && "text-muted-foreground")} />
    </Link>
  );
}

// The store's products and the gaps in their details; each number opens the filtered list.
export async function OverviewCatalog({ storeId }: { storeId: string }) {
  const { total, noLocation, noName } = await getCatalogHealth(storeId);

  return (
    <OverviewSection
      title="Products"
      action={
        <Link href="/manage/products" className={buttonVariants({ variant: "ghost" })}>
          See all
        </Link>
      }
    >
      <Card className="grid grid-cols-3 py-1">
        <StatLink href="/manage/products" label="In your store" value={total} />
        <StatLink href="/manage/products?filter=no-location" label="No location" value={noLocation} />
        <StatLink href="/manage/products?filter=no-name" label="No name" value={noName} />
      </Card>
    </OverviewSection>
  );
}

export function OverviewCatalogSkeleton() {
  return <OverviewSectionSkeleton className="h-24" />;
}
