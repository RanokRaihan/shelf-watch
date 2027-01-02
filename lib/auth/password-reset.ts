import "server-only";

import { after } from "next/server";

import { PASSWORD_RESET_TTL_MS } from "@/lib/auth/auth-config";
import { hashSecret } from "@/lib/auth/passwords";
import { getSession } from "@/lib/auth/session";
import { hashToken, newToken } from "@/lib/auth/tokens";
import { emailLinkOrigin } from "@/lib/core/app-url";
import { getClientIp } from "@/lib/core/client-ip";
import { AppError } from "@/lib/core/errors";
import { logError } from "@/lib/core/log";
import { assertRateLimit, hitRateLimit, RATE_LIMITS } from "@/lib/core/rate-limit";
import { db } from "@/lib/db";
import { passwordChangedEmail, passwordResetEmail } from "@/lib/email/password-reset-email";
import { sendEmail } from "@/lib/email/send-email";

const LINK_GONE = "This link doesn't work anymore. Ask for a new one.";

// Who may reset by email. An unverified address could belong to a stranger.
const CAN_RESET = {
  status: "ACTIVE",
  passwordHash: { not: null },
  email: { not: null },
  emailVerifiedAt: { not: null },
} as const;

const userLimitKey = (userId: string) => `password-reset:user:${userId}`;

// Saves a new token, replacing the old one, and emails the link. Throws when the email isn't accepted.
async function sendResetLink(user: { id: string; email: string }, origin: string): Promise<void> {
  const token = newToken();
  const tokenHash = hashToken(token);
  const now = new Date();
  const fields = {
    tokenHash,
    expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
    createdAt: now,
  };
  await db.passwordResetToken.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...fields },
    update: fields,
  });

  try {
    await sendEmail({
      to: user.email,
      ...passwordResetEmail({
        url: `${origin}/reset-password/${token}`,
        minutes: PASSWORD_RESET_TTL_MS / 60_000,
      }),
    });
  } catch (error) {
    // Matched on the hash, so a newer link from a parallel request stays.
    await db.passwordResetToken.deleteMany({ where: { tokenHash } });
    throw error;
  }
}

/** Emails a reset link if the account can have one. The caller never learns whether it did. */
export async function requestPasswordReset(identifier: string): Promise<void> {
  await assertRateLimit(`password-reset:ip:${await getClientIp()}`, RATE_LIMITS.passwordResetIp);
  const origin = await emailLinkOrigin();

  // After the response, so its timing doesn't show whether the account exists.
  after(async () => {
    try {
      const user = await db.user.findFirst({
        where: {
          ...CAN_RESET,
          ...(identifier.includes("@")
            ? { email: identifier.toLowerCase() }
            : { username: identifier.toLowerCase() }),
        },
        select: { id: true, email: true },
      });
      if (!user?.email) return;
      if (!(await hitRateLimit(userLimitKey(user.id), RATE_LIMITS.passwordResetUser))) return;
      await sendResetLink({ id: user.id, email: user.email }, origin);
    } catch (error) {
      logError("[password-reset] request failed", error);
    }
  });
}

/** Emails a reset link to the signed-in user (`/manage/login`), with real errors since we know who they are. */
export async function requestOwnPasswordReset(): Promise<void> {
  const auth = await getSession();
  if (!auth) throw new AppError("UNAUTHENTICATED", "Unlock with your PIN first.");

  const user = await db.user.findFirst({
    where: { ...CAN_RESET, id: auth.user.id },
    select: { id: true, email: true },
  });
  if (!user?.email) throw new AppError("CONFLICT", "Verify your email first.");

  await assertRateLimit(userLimitKey(user.id), RATE_LIMITS.passwordResetUser);
  const origin = await emailLinkOrigin();
  try {
    await sendResetLink({ id: user.id, email: user.email }, origin);
  } catch (error) {
    logError("[password-reset] send failed", error);
    throw new AppError("INTERNAL", "Couldn't send the email. Try again in a few minutes.");
  }
}

const activeToken = (token: string) => ({
  tokenHash: hashToken(token),
  expiresAt: { gt: new Date() },
  user: CAN_RESET,
});

/** Whether the link still works. Doesn't use it up, since email scanners open links. */
export async function isResetLinkActive(token: string): Promise<boolean> {
  return (await db.passwordResetToken.count({ where: activeToken(token) })) > 0;
}

/** Saves a new password, uses up the link and ends all of the user's sessions. Devices and the PIN stay. */
export async function resetPassword(token: string, password: string): Promise<void> {
  await assertRateLimit(
    `password-reset-save:ip:${await getClientIp()}`,
    RATE_LIMITS.passwordResetSaveIp,
  );
  const origin = await emailLinkOrigin();

  const found = await db.passwordResetToken.findFirst({
    where: activeToken(token),
    select: { userId: true },
  });
  if (!found) throw new AppError("CONFLICT", LINK_GONE);
  const { userId } = found;
  const passwordHash = await hashSecret(password);

  const email = await db.$transaction(async (tx) => {
    // The delete claims the link, so only one of two parallel submits gets through.
    const { count } = await tx.passwordResetToken.deleteMany({ where: activeToken(token) });
    if (count === 0) throw new AppError("CONFLICT", LINK_GONE);

    const user = await tx.user.update({
      where: { id: userId },
      data: { passwordHash },
      select: { email: true },
    });
    await tx.session.deleteMany({ where: { userId } });
    // Otherwise earlier wrong tries would still refuse the new password.
    await tx.rateLimit.deleteMany({
      where: {
        OR: [
          { key: { startsWith: `sign-in-fail:user:${userId}` } },
          { key: { startsWith: `sign-in-fail-daily:user:${userId}` } },
          { key: `manager-password:user:${userId}` },
        ],
      },
    });
    return user.email;
  });

  if (!email) return;
  after(async () => {
    try {
      await sendEmail({
        to: email,
        ...passwordChangedEmail({ resetUrl: `${origin}/forgot-password` }),
      });
    } catch (error) {
      logError("[password-reset] password changed email failed", error);
    }
  });
}
