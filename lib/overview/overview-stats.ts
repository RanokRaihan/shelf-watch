import "server-only";

import { cache } from "react";

import type { PullAction } from "@/app/generated/prisma/client";
import { db } from "@/lib/db";
import { productDisplayName } from "@/lib/products/products";
import { addDays, dayToDbDate, dbDateToDay, todayIn } from "@/lib/pulls/pull-dates";
import { countPullBuckets } from "@/lib/pulls/pull-items";

// Numbers for the manager Overview. Callers pass the store from `requirePermission()`, never client input.

const DAY_MS = 24 * 60 * 60 * 1000;

// The tiles and Today's progress both need these; one query set per request.
export const countOverviewBuckets = cache(countPullBuckets);

type HandledAction = Extract<PullAction, "PULLED" | "SKIPPED">;

type HandledItem = {
  pullItemId: string;
  action: HandledAction;
  userId: string;
  day: string;
  pullDate: string;
  gtin: string;
  name: string;
  units: number;
};

// Handled items with the latest event that set their status; undone actions drop out, a redo counts once.
async function listHandledItems(
  storeId: string,
  timezone: string,
  days: number,
): Promise<HandledItem[]> {
  const now = new Date();
  const firstDay = addDays(todayIn(timezone, now), -(days - 1));
  const events = await db.pullEvent.findMany({
    where: {
      createdAt: { gte: new Date(now.getTime() - (days + 1) * DAY_MS) },
      OR: [
        { action: "PULLED", pullItem: { storeId, status: "PULLED" } },
        { action: "SKIPPED", pullItem: { storeId, status: "SKIPPED" } },
      ],
    },
    orderBy: { createdAt: "desc" },
    select: {
      pullItemId: true,
      action: true,
      userId: true,
      createdAt: true,
      pullItem: {
        select: {
          gtin: true,
          pullDate: true,
          pulledQuantity: true,
          productName: true,
          product: { select: { name: true } },
        },
      },
    },
  });

  const seen = new Set<string>();
  const items: HandledItem[] = [];
  for (const event of events) {
    if (seen.has(event.pullItemId)) continue;
    seen.add(event.pullItemId);
    const day = todayIn(timezone, event.createdAt);
    if (day < firstDay) continue;
    items.push({
      pullItemId: event.pullItemId,
      action: event.action as HandledAction,
      userId: event.userId,
      day,
      pullDate: dbDateToDay(event.pullItem.pullDate),
      gtin: event.pullItem.gtin,
      name: event.pullItem.productName ?? productDisplayName(null, event.pullItem.product.name),
      units: event.pullItem.pulledQuantity ?? 0,
    });
  }
  return items;
}

export type TodayProgress = { pulled: number; skipped: number; left: number };

export async function getTodayProgress(storeId: string, timezone: string): Promise<TodayProgress> {
  const today = todayIn(timezone);
  const [buckets, handled] = await Promise.all([
    countOverviewBuckets(storeId, today),
    listHandledItems(storeId, timezone, 1),
  ]);
  return {
    pulled: handled.filter((item) => item.action === "PULLED").length,
    skipped: handled.filter((item) => item.action === "SKIPPED").length,
    left: buckets.previous + buckets.today,
  };
}

export type DayCount = { day: string; count: number };

/** Pending pull items per day for the `days` days after today, zeros included. */
export async function getUpcomingLoad(
  storeId: string,
  timezone: string,
  days = 7,
): Promise<DayCount[]> {
  const today = todayIn(timezone);
  const rows = await db.pullItem.groupBy({
    by: ["pullDate"],
    where: {
      storeId,
      status: "PENDING",
      pullDate: { gt: dayToDbDate(today), lte: dayToDbDate(addDays(today, days)) },
    },
    _count: { _all: true },
  });
  const counts = new Map(rows.map((row) => [dbDateToDay(row.pullDate), row._count._all]));
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(today, i + 1);
    return { day, count: counts.get(day) ?? 0 };
  });
}

export type ActivityDay = { day: string; added: number; pulled: number; skipped: number };

export type TeamRow = {
  id: string;
  name: string;
  added: number;
  pulled: number;
  skipped: number;
  lastActiveAt: Date | null;
};

export type TopProduct = { gtin: string; name: string; count: number };

export type Activity = {
  days: ActivityDay[];
  // `units` leaves out items pulled before quantities were recorded.
  totals: { added: number; pulled: number; skipped: number; units: number };
  // Share of handled items marked on or before their pull date; null when nothing was handled.
  onTimeRate: number | null;
  team: TeamRow[];
  topProducts: TopProduct[];
};

/** Added, pulled and skipped over the last `rangeDays` store days, by day, member and product. */
export async function getActivity(
  storeId: string,
  timezone: string,
  rangeDays: number,
): Promise<Activity> {
  const now = new Date();
  const today = todayIn(timezone, now);
  const firstDay = addDays(today, -(rangeDays - 1));

  const [created, handled, members, lastEvents] = await Promise.all([
    db.pullItem.findMany({
      where: {
        storeId,
        status: { not: "DELETED" },
        createdAt: { gte: new Date(now.getTime() - (rangeDays + 1) * DAY_MS) },
      },
      select: { createdAt: true, createdById: true },
    }),
    listHandledItems(storeId, timezone, rangeDays),
    db.user.findMany({
      where: { storeId, status: "ACTIVE" },
      select: { id: true, name: true },
    }),
    db.pullEvent.groupBy({
      by: ["userId"],
      where: { pullItem: { storeId } },
      _max: { createdAt: true },
    }),
  ]);
  const added = created
    .map((item) => ({ userId: item.createdById, day: todayIn(timezone, item.createdAt) }))
    .filter((item) => item.day >= firstDay);

  const days: ActivityDay[] = Array.from({ length: rangeDays }, (_, i) => ({
    day: addDays(firstDay, i),
    added: 0,
    pulled: 0,
    skipped: 0,
  }));
  const byDay = new Map(days.map((entry) => [entry.day, entry]));
  const lastActive = new Map(lastEvents.map((row) => [row.userId, row._max.createdAt]));
  const team = new Map<string, TeamRow>(
    members.map((member) => [
      member.id,
      { ...member, added: 0, pulled: 0, skipped: 0, lastActiveAt: lastActive.get(member.id) ?? null },
    ]),
  );

  for (const item of added) {
    const entry = byDay.get(item.day);
    if (entry) entry.added += 1;
    const row = team.get(item.userId);
    if (row) row.added += 1;
  }

  let onTime = 0;
  const products = new Map<string, TopProduct>();
  for (const item of handled) {
    const key = item.action === "PULLED" ? "pulled" : "skipped";
    const entry = byDay.get(item.day);
    if (entry) entry[key] += 1;
    const row = team.get(item.userId);
    if (row) row[key] += 1;
    if (item.day <= item.pullDate) onTime += 1;
    if (item.action === "PULLED") {
      const product = products.get(item.gtin) ?? { gtin: item.gtin, name: item.name, count: 0 };
      product.count += 1;
      products.set(item.gtin, product);
    }
  }

  const totals = {
    added: added.length,
    pulled: handled.filter((item) => item.action === "PULLED").length,
    skipped: handled.filter((item) => item.action === "SKIPPED").length,
    units: handled.reduce((sum, item) => sum + item.units, 0),
  };

  return {
    days,
    totals,
    onTimeRate: handled.length > 0 ? onTime / handled.length : null,
    team: [...team.values()].sort(
      (a, b) =>
        b.added + b.pulled + b.skipped - (a.added + a.pulled + a.skipped) ||
        a.name.localeCompare(b.name),
    ),
    topProducts: [...products.values()]
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 5),
  };
}

export type CatalogHealth = { total: number; noLocation: number; noName: number };

export async function getCatalogHealth(storeId: string): Promise<CatalogHealth> {
  const [total, noLocation, noName] = await Promise.all([
    db.storeProduct.count({ where: { storeId } }),
    db.storeProduct.count({ where: { storeId, aisle: null, section: null, shelf: null } }),
    db.storeProduct.count({ where: { storeId, name: null, product: { name: null } } }),
  ]);
  return { total, noLocation, noName };
}
