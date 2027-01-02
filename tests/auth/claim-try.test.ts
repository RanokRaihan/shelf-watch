import { beforeEach, describe, expect, it, vi } from "vitest";

import { claimTry, type TryLimit } from "@/lib/core/rate-limit";

type Window = { key: string; windowStart: Date };

const { rows } = vi.hoisted(() => ({ rows: new Map<string, { key: string; start: number; count: number }>() }));
const idOf = ({ key, windowStart }: Window) => `${key}@${windowStart.getTime()}`;

// An in-memory `RateLimit` table: each call is atomic, as one statement is in Postgres.
vi.mock("@/lib/db", () => ({
  db: {
    rateLimit: {
      upsert: async ({ create }: { create: Window }) => {
        const row = rows.get(idOf(create)) ?? { key: create.key, start: create.windowStart.getTime(), count: 0 };
        row.count += 1;
        rows.set(idOf(create), row);
        return { count: row.count };
      },
      findUnique: async ({ where }: { where: { key_windowStart: Window } }) =>
        rows.get(idOf(where.key_windowStart)) ?? null,
      aggregate: async ({ where }: { where: { key: string; windowStart: { gt: Date; lt?: Date } } }) => {
        const counts = [...rows.values()]
          .filter((row) => row.key === where.key && row.start > where.windowStart.gt.getTime())
          .filter((row) => !where.windowStart.lt || row.start < where.windowStart.lt.getTime())
          .map((row) => row.count);
        return { _sum: { count: counts.length ? counts.reduce((a, b) => a + b) : null } };
      },
      updateMany: async ({ where }: { where: { OR: Window[] } }) => {
        for (const window of where.OR) {
          const row = rows.get(idOf(window));
          if (row && row.count > 0) row.count -= 1;
        }
      },
      deleteMany: async () => {},
    },
  },
}));

const MINUTE = 60_000;
const pair: TryLimit = { key: "pair", rule: { limit: 5, windowMs: 15 * MINUTE } };
const daily: TryLimit = { key: "daily", rule: { limit: 10, periodMs: 24 * 60 * MINUTE } };
const total = (key: string) =>
  [...rows.values()].filter((row) => row.key === key).reduce((sum, row) => sum + row.count, 0);

describe("claimTry", () => {
  beforeEach(() => {
    rows.clear();
    vi.useFakeTimers({ now: new Date("2027-01-01T12:00:00Z"), toFake: ["Date"] });
    return () => vi.useRealTimers();
  });

  it.each([
    [pair, 5],
    [daily, 10],
  ])("lets at most the limit through in a parallel burst (%j)", async (limit, max) => {
    const claims = await Promise.all(Array.from({ length: 200 }, () => claimTry([limit])));
    expect(claims.filter(Boolean)).toHaveLength(max);
    expect(total(limit.key)).toBe(max);
  });

  it("doesn't count refused tries on any limit", async () => {
    for (let i = 0; i < 8; i++) await claimTry([pair, daily]);
    expect(total("pair")).toBe(5);
    expect(total("daily")).toBe(5);
  });

  it("gives the try back on undo", async () => {
    for (let i = 0; i < 20; i++) await (await claimTry([pair, daily]))!.undo();
    expect(total("pair")).toBe(0);
    expect(total("daily")).toBe(0);
  });

  it("keeps the daily limit across short windows and lets go after a day", async () => {
    for (let window = 0; window < 2; window++) {
      for (let i = 0; i < 5; i++) expect(await claimTry([pair, daily])).not.toBeNull();
      vi.advanceTimersByTime(15 * MINUTE);
    }
    expect(await claimTry([pair, daily])).toBeNull();
    vi.advanceTimersByTime(24 * 60 * MINUTE);
    expect(await claimTry([pair, daily])).not.toBeNull();
  });
});
