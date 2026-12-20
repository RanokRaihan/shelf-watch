import "server-only";

import { hashSecret, verifySecret } from "@/lib/auth/passwords";
import {
  hitRateLimit,
  hitRollingLimit,
  isOverRateLimit,
  isOverRollingLimit,
  SIGN_IN_FAILURES,
} from "@/lib/core/rate-limit";

// Checked when there's no real hash, so every failure takes about as long.
let dummyHash: Promise<string> | undefined;
function getDummyHash() {
  dummyHash ??= hashSecret("shelfwatch-dummy-password");
  return dummyHash;
}

/**
 * Checks a password against the wrong-password limits (docs/auth-flow.md 5), counting a miss.
 * False when it's wrong, blocked, or there's no user. `/sign-in` and the PIN reset share the counts.
 */
export async function checkPassword(
  user: { id: string; passwordHash: string } | null,
  password: string,
  ip: string,
): Promise<boolean> {
  const keys = user && {
    pair: `sign-in-fail:user:${user.id}:ip:${ip}`,
    pairDaily: `sign-in-fail-daily:user:${user.id}:ip:${ip}`,
    user: `sign-in-fail:user:${user.id}`,
  };
  const blocked =
    !!keys &&
    (
      await Promise.all([
        isOverRateLimit(keys.pair, SIGN_IN_FAILURES.pair),
        isOverRollingLimit(keys.pairDaily, SIGN_IN_FAILURES.pairDaily),
        isOverRollingLimit(keys.user, SIGN_IN_FAILURES.user),
      ])
    ).some(Boolean);

  if (!user || !keys || blocked) {
    await verifySecret(password, await getDummyHash());
    return false;
  }
  if (await verifySecret(password, user.passwordHash)) return true;

  await Promise.all([
    hitRateLimit(keys.pair, SIGN_IN_FAILURES.pair),
    hitRollingLimit(keys.pairDaily, SIGN_IN_FAILURES.pairDaily),
    hitRollingLimit(keys.user, SIGN_IN_FAILURES.user),
  ]);
  return false;
}
