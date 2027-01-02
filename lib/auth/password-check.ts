import "server-only";

import { hashSecret, verifySecret } from "@/lib/auth/passwords";
import { claimTry, SIGN_IN_FAILURES } from "@/lib/core/rate-limit";

// Checked when there's no real hash, so every failure takes about as long.
let dummyHash: Promise<string> | undefined;
function getDummyHash() {
  dummyHash ??= hashSecret("shelfwatch-dummy-password");
  return dummyHash;
}

/**
 * Checks a password against the wrong-password limits (docs/auth-flow.md 5); only misses stay counted.
 * False when it's wrong, blocked, or there's no user. `/sign-in` and the PIN reset share the counts.
 */
export async function checkPassword(
  user: { id: string; passwordHash: string } | null,
  password: string,
  ip: string,
): Promise<boolean> {
  const attempt =
    user &&
    (await claimTry([
      { key: `sign-in-fail:user:${user.id}:ip:${ip}`, rule: SIGN_IN_FAILURES.pair },
      { key: `sign-in-fail-daily:user:${user.id}:ip:${ip}`, rule: SIGN_IN_FAILURES.pairDaily },
      { key: `sign-in-fail:user:${user.id}`, rule: SIGN_IN_FAILURES.user },
    ]));

  if (!user || !attempt) {
    await verifySecret(password, await getDummyHash());
    return false;
  }
  if (!(await verifySecret(password, user.passwordHash))) return false;

  await attempt.undo();
  return true;
}
