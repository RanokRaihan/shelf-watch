"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

export type TabLink = {
  href: string;
  label: string;
  // Active only on `href` itself, not on its sub-pages.
  exact?: boolean;
  badge?: React.ReactNode;
};

function isActive(tab: TabLink, pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname === tab.href) return true;
  return !tab.exact && pathname.startsWith(`${tab.href}/`);
}

// Underlined tab links. `pathname` null renders none as active (Suspense fallback).
export function TabLinks({
  tabs,
  pathname,
  className,
  compact = false,
}: {
  tabs: TabLink[];
  pathname: string | null;
  className?: string;
  // Smaller and closer together on phones, for bars with many tabs.
  compact?: boolean;
}) {
  const listRef = useRef<HTMLUListElement>(null);

  // Brings the active tab into view when the bar is wider than the screen.
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector('[aria-current="page"]');
    if (!list || !active) return;
    const bar = list.getBoundingClientRect();
    const tab = active.getBoundingClientRect();
    if (tab.right > bar.right) list.scrollLeft += tab.right - bar.right;
    else if (tab.left < bar.left) list.scrollLeft -= bar.left - tab.left;
  }, [pathname]);

  return (
    <ul
      ref={listRef}
      className={cn(
        "flex min-w-0 overflow-x-auto [scrollbar-width:none]",
        compact ? "gap-3 sm:gap-6" : "gap-6",
        className,
      )}
    >
      {tabs.map((tab) => {
        const active = isActive(tab, pathname);
        return (
          <li key={tab.href} className="shrink-0">
            <Link
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-12 items-center gap-2 border-b-2 font-medium whitespace-nowrap transition-colors outline-none focus-visible:text-foreground",
                compact ? "text-sm sm:text-base" : "text-base",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
              {tab.badge}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
