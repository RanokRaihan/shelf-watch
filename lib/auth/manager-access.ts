import "server-only";

import { MANAGER_TTL_MS, MAX_FAILED_ATTEMPTS } from "@/lib/auth/auth-config";
import { db } from "@/lib/db";
import { AppError } from "@/lib/core/errors";
import {
  claimTry,
  isOverRollingLimit,
  MANAGER_PASSWORD_FAILURES,
} from "@/lib/core/rate-limit";
import { verifySecret } from "@/lib/auth/passwords";
import { canOpenManage, endSession, getSession, hasManagerAccess } from "@/lib/auth/session";
import type { ManagerLoginValues } from "@/lib/validations/manager-login.validation";

const PAUSED =
  "Manager access is paused after too many wrong passwords. Try again in 24 hours.";

const SESSION_ENDED = "Too many wrong passwords. Unlock with your PIN again.";

// Manager access (docs/auth-flow.md 4.5 and 5): wrong passwords count on this session, and the 5th ends it.
// They also count per user across sessions, so re-unlocking with the PIN doesn't reset them.
export async function confirmManagerPassword({
  password,
}: ManagerLoginValues): Promise<void> {
  const auth = await getSession();
  if (!auth) throw new AppError("UNAUTHENTICATED", "Unlock with your PIN first.");
  if (!canOpenManage(auth)) {
    throw new AppError("FORBIDDEN", "You can't open the manager tools.");
  }
  if (hasManagerAccess(auth)) return;

  const user = await db.user.findUniqueOrThrow({
    where: { id: auth.user.id },
    select: { passwordHash: true },
  });
  // `canOpenManage` already needs a password; this covers one removed in between.
  if (!user.passwordHash) {
    throw new AppError("FORBIDDEN", "Add a password to your account first.");
  }

  const failuresKey = `manager-password:user:${auth.user.id}`;
  // Both counts go up before the password is compared, so parallel guesses can't pass them.
  const attempt = await claimTry([{ key: failuresKey, rule: MANAGER_PASSWORD_FAILURES }]);
  if (!attempt) throw new AppError("RATE_LIMITED", PAUSED, { password: [PAUSED] });

  const [claimed] = await db.session.updateManyAndReturn({
    where: { id: auth.session.id, failedPasswordAttempts: { lt: MAX_FAILED_ATTEMPTS } },
    data: { failedPasswordAttempts: { increment: 1 } },
    select: { failedPasswordAttempts: true },
  });
  if (!claimed) {
    await attempt.undo();
    await endSession();
    throw new AppError("UNAUTHENTICATED", SESSION_ENDED);
  }

  if (!(await verifySecret(password, user.passwordHash))) {
    const left = MAX_FAILED_ATTEMPTS - claimed.failedPasswordAttempts;
    if (left <= 0) {
      await endSession();
      // No field error, so the form toasts and refreshes to /unlock.
      throw new AppError("UNAUTHENTICATED", SESSION_ENDED);
    }
    if (await isOverRollingLimit(failuresKey, MANAGER_PASSWORD_FAILURES)) {
      throw new AppError("RATE_LIMITED", PAUSED, { password: [PAUSED] });
    }
    const message = `Wrong password. ${left} ${left === 1 ? "try" : "tries"} left.`;
    throw new AppError("UNAUTHENTICATED", message, { password: [message] });
  }

  await attempt.undo();
  const { count } = await db.session.updateMany({
    where: { id: auth.session.id },
    data: {
      failedPasswordAttempts: 0,
      managerUntil: new Date(Date.now() + MANAGER_TTL_MS),
    },
  });
  // A parallel wrong try ended the session meanwhile.
  if (count === 0) throw new AppError("UNAUTHENTICATED", SESSION_ENDED);
}

/**
 * Ends manager access on this session (the Lock button): clears
 * `managerUntil`, so manager pages need the password again. The session and
 * device stay, and no cookies change. Does nothing without a session.
 */
export async function lockManagerAccess(): Promise<void> {
  const auth = await getSession();
  if (!auth) return;
  await db.session.update({
    where: { id: auth.session.id },
    data: { managerUntil: null },
  });
}
