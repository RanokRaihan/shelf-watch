import "server-only";

import { db } from "@/lib/db";
import { AppError } from "@/lib/core/errors";

export type RateLimitRule = { limit: number; windowMs: number };
export type RollingRule = { limit: number; periodMs: number };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const RATE_LIMITS = {
  register: { limit: 5, windowMs: 60 * MINUTE },
  joinIp: { limit: 10, windowMs: 60 * MINUTE },
  joinToken: { limit: 30, windowMs: 60 * MINUTE },
  rejoinIp: { limit: 10, windowMs: 15 * MINUTE },
  signInIp: { limit: 20, windowMs: 15 * MINUTE },
  lookupStore: { limit: 120, windowMs: MINUTE },
  // Open Food Facts allows about 100 product reads a minute per server IP.
  lookupProvider: { limit: 80, windowMs: MINUTE },
  productSaveStore: { limit: 60, windowMs: MINUTE },
  editRequestUser: { limit: 30, windowMs: HOUR },
} satisfies Record<string, RateLimitRule>;

// Wrong `/manage/login` passwords per user, across sessions (audit A3).
export const MANAGER_PASSWORD_FAILURES: RollingRule = { limit: 20, periodMs: 24 * HOUR };

export const MAX_PENDING_MEMBERS = 25;

const TOO_MANY = "Too many tries. Wait a few minutes and try again.";
const CLEANUP_AFTER_MS = 24 * HOUR;

function cleanUpOldWindows(now: number) {
  db.rateLimit
    .deleteMany({ where: { windowStart: { lt: new Date(now - CLEANUP_AFTER_MS) } } })
    .catch((error) => console.error("[rate-limit] cleanup failed", error));
}

async function countHit(key: string, windowMs: number): Promise<number> {
  const now = Date.now();
  const windowStart = new Date(now - (now % windowMs));
  const { count } = await db.rateLimit.upsert({
    where: { key_windowStart: { key, windowStart } },
    create: { key, windowStart },
    update: { count: { increment: 1 } },
    select: { count: true },
  });
  if (Math.random() < 0.02) cleanUpOldWindows(now);
  return count;
}

/** Counts one hit in the current fixed window; false when the key is over its limit. */
export async function hitRateLimit(key: string, { limit, windowMs }: RateLimitRule): Promise<boolean> {
  return (await countHit(key, windowMs)) <= limit;
}

// Rolling counts sum hourly windows, so `periodMs` can't be longer than the cleanup age.
async function sumRecentHits(key: string, periodMs: number): Promise<number> {
  const { _sum } = await db.rateLimit.aggregate({
    where: { key, windowStart: { gt: new Date(Date.now() - periodMs) } },
    _sum: { count: true },
  });
  return _sum.count ?? 0;
}

/** True when `key` already has `limit` hits in the last `periodMs`. Doesn't count a hit. */
export async function isOverRollingLimit(key: string, { limit, periodMs }: RollingRule): Promise<boolean> {
  return (await sumRecentHits(key, periodMs)) >= limit;
}

/** Counts one hit; true when that hit reaches the rolling limit. */
export async function hitRollingLimit(key: string, { limit, periodMs }: RollingRule): Promise<boolean> {
  await countHit(key, HOUR);
  return (await sumRecentHits(key, periodMs)) >= limit;
}

export async function assertRateLimit(key: string, rule: RateLimitRule): Promise<void> {
  if (!(await hitRateLimit(key, rule))) throw new AppError("RATE_LIMITED", TOO_MANY);
}
