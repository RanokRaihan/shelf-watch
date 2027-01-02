import "server-only";

import { logError } from "@/lib/core/log";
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
  productSaveStore: { limit: 60, windowMs: MINUTE },
  editRequestUser: { limit: 30, windowMs: HOUR },
  emailCodeUser: { limit: 5, windowMs: HOUR },
  emailCodeAddress: { limit: 5, windowMs: HOUR },
  phoneCodeHour: { limit: 5, windowMs: HOUR },
  phoneCodeDay: { limit: 10, windowMs: 24 * HOUR },
  phoneCodeIp: { limit: 10, windowMs: 24 * HOUR },
  // All stores together. The monthly share is `MONTHLY_CODE_SEGMENT_LIMIT`.
  phoneCodeApp: { limit: 50, windowMs: 24 * HOUR },
  phoneChangeUser: { limit: 10, windowMs: HOUR },
  passwordResetIp: { limit: 5, windowMs: 15 * MINUTE },
  passwordResetUser: { limit: 3, windowMs: HOUR },
  passwordResetSaveIp: { limit: 10, windowMs: 15 * MINUTE },
  pinResetUser: { limit: 5, windowMs: HOUR },
  pinResetIp: { limit: 10, windowMs: 15 * MINUTE },
  pinResetToken: { limit: 30, windowMs: HOUR },
  pinResetNewPhone: { limit: 5, windowMs: HOUR },
} satisfies Record<string, RateLimitRule>;

// Wrong `/manage/login` passwords per user, across sessions (audit A3).
export const MANAGER_PASSWORD_FAILURES: RollingRule = { limit: 20, periodMs: 24 * HOUR };

// Wrong `/sign-in` passwords (audit A8). Counted per user and IP, so one outsider can't lock
// the account; the per-user cap only stops guessing spread across many IPs.
export const SIGN_IN_FAILURES = {
  pair: { limit: 5, windowMs: 15 * MINUTE },
  pairDaily: { limit: 20, periodMs: 24 * HOUR },
  user: { limit: 100, periodMs: 24 * HOUR },
} as const satisfies { pair: RateLimitRule; pairDaily: RollingRule; user: RollingRule };

// Wrong PINs in the store QR login (audit A15). Kept off the User lock, so outsiders can't lock a member's own phone.
export const REJOIN_FAILURES = {
  pair: { limit: 5, windowMs: 15 * MINUTE },
  user: { limit: 10, periodMs: 24 * HOUR },
} as const satisfies { pair: RateLimitRule; user: RollingRule };

export const MAX_PENDING_MEMBERS = 25;

const TOO_MANY = "Too many tries. Wait a few minutes and try again.";
const CLEANUP_AFTER_MS = 24 * HOUR;

function cleanUpOldWindows(now: number) {
  db.rateLimit
    .deleteMany({ where: { windowStart: { lt: new Date(now - CLEANUP_AFTER_MS) } } })
    .catch((error) => logError("[rate-limit] cleanup failed", error));
}

async function countHit(key: string, windowMs: number, now = Date.now()): Promise<number> {
  const windowStart = windowStartOf(now, windowMs);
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

function windowStartOf(now: number, windowMs: number): Date {
  return new Date(now - (now % windowMs));
}

/** True when `key` already has `limit` hits in the current fixed window. Doesn't count a hit. */
export async function isOverRateLimit(key: string, { limit, windowMs }: RateLimitRule): Promise<boolean> {
  const row = await db.rateLimit.findUnique({
    where: { key_windowStart: { key, windowStart: windowStartOf(Date.now(), windowMs) } },
    select: { count: true },
  });
  return (row?.count ?? 0) >= limit;
}

// Rolling counts sum hourly windows, so `periodMs` can't be longer than the cleanup age.
async function sumRecentHits(key: string, periodMs: number, before?: Date): Promise<number> {
  const { _sum } = await db.rateLimit.aggregate({
    where: { key, windowStart: { gt: new Date(Date.now() - periodMs), lt: before } },
    _sum: { count: true },
  });
  return _sum.count ?? 0;
}

/** True when `key` already has `limit` hits in the last `periodMs`. Doesn't count a hit. */
export async function isOverRollingLimit(key: string, { limit, periodMs }: RollingRule): Promise<boolean> {
  return (await sumRecentHits(key, periodMs)) >= limit;
}

export type TryLimit = { key: string; rule: RateLimitRule | RollingRule };

/**
 * Counts a try at a secret before it's compared, so parallel guesses can't pass a limit.
 * Null when any limit is used up; that try isn't counted. Call `undo` when the secret was right.
 */
export async function claimTry(limits: TryLimit[]): Promise<{ undo: () => Promise<void> } | null> {
  const over = await Promise.all(
    limits.map(({ key, rule }) =>
      "windowMs" in rule ? isOverRateLimit(key, rule) : isOverRollingLimit(key, rule),
    ),
  );
  if (over.some(Boolean)) return null;

  const now = Date.now();
  const counted: { key: string; windowStart: Date }[] = [];
  const undo = async () => {
    if (counted.length === 0) return;
    await db.rateLimit.updateMany({
      where: { OR: counted, count: { gt: 0 } },
      data: { count: { decrement: 1 } },
    });
  };

  for (const { key, rule } of limits) {
    const windowMs = "windowMs" in rule ? rule.windowMs : HOUR;
    const count = await countHit(key, windowMs, now);
    const windowStart = windowStartOf(now, windowMs);
    counted.push({ key, windowStart });
    // Older windows plus this try's own place, so a burst lets exactly the limit through.
    const earlier = "windowMs" in rule ? 0 : await sumRecentHits(key, rule.periodMs, windowStart);
    if (earlier + count > rule.limit) {
      await undo();
      return null;
    }
  }
  return { undo };
}

export async function assertRateLimit(key: string, rule: RateLimitRule): Promise<void> {
  if (!(await hitRateLimit(key, rule))) throw new AppError("RATE_LIMITED", TOO_MANY);
}
