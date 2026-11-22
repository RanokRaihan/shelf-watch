import "server-only";

import { db } from "@/lib/db";
import { AppError } from "@/lib/core/errors";

export type RateLimitRule = { limit: number; windowMs: number };

const MINUTE = 60_000;

export const RATE_LIMITS = {
  register: { limit: 5, windowMs: 60 * MINUTE },
  joinIp: { limit: 10, windowMs: 60 * MINUTE },
  joinToken: { limit: 30, windowMs: 60 * MINUTE },
  rejoinIp: { limit: 10, windowMs: 15 * MINUTE },
  signInIp: { limit: 20, windowMs: 15 * MINUTE },
  lookupStore: { limit: 120, windowMs: MINUTE },
  // Open Food Facts allows about 100 product reads a minute per server IP.
  lookupProvider: { limit: 80, windowMs: MINUTE },
} satisfies Record<string, RateLimitRule>;

export const MAX_PENDING_MEMBERS = 25;

const TOO_MANY = "Too many tries. Wait a few minutes and try again.";
const CLEANUP_AFTER_MS = 24 * 60 * MINUTE;

function cleanUpOldWindows(now: number) {
  db.rateLimit
    .deleteMany({ where: { windowStart: { lt: new Date(now - CLEANUP_AFTER_MS) } } })
    .catch((error) => console.error("[rate-limit] cleanup failed", error));
}

/** Counts one hit in the current fixed window; false when the key is over its limit. */
export async function hitRateLimit(key: string, { limit, windowMs }: RateLimitRule): Promise<boolean> {
  const now = Date.now();
  const windowStart = new Date(now - (now % windowMs));
  const { count } = await db.rateLimit.upsert({
    where: { key_windowStart: { key, windowStart } },
    create: { key, windowStart },
    update: { count: { increment: 1 } },
    select: { count: true },
  });
  if (Math.random() < 0.02) cleanUpOldWindows(now);
  return count <= limit;
}

export async function assertRateLimit(key: string, rule: RateLimitRule): Promise<void> {
  if (!(await hitRateLimit(key, rule))) throw new AppError("RATE_LIMITED", TOO_MANY);
}
