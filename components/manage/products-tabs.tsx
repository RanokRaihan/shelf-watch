"use client";

import { usePathname } from "next/navigation";

import { TabLinks } from "@/components/layout/tab-links";

// `pathname` null renders none as active (Suspense fallback).
export function ProductsTabLinks({
  pathname,
  requests = 0,
}: {
  pathname: string | null;
  requests?: number;
}) {
  return (
    <TabLinks
      pathname={pathname}
      tabs={[
        { href: "/manage/products", label: "All products", exact: true },
        {
          href: "/manage/products/requests",
          label: "Requests",
          badge:
            requests > 0 ? (
              <span className="text-muted-foreground tabular-nums">
                ({requests > 99 ? "99+" : requests})
              </span>
            ) : undefined,
        },
      ]}
    />
  );
}

export function ProductsTabs({ requests }: { requests: number }) {
  return <ProductsTabLinks pathname={usePathname()} requests={requests} />;
}
