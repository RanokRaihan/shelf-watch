import "server-only";

import { randomInt } from "node:crypto";

import {
  EMAIL_CODE_RESEND_MS,
  EMAIL_CODE_TTL_MS,
  MAX_EMAIL_CODE_ATTEMPTS,
} from "@/lib/auth/auth-config";
import { hashSecret, verifySecret } from "@/lib/auth/passwords";
import { AppError } from "@/lib/core/errors";
import { assertRateLimit, RATE_LIMITS } from "@/lib/core/rate-limit";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email/send-email";
import { EMAIL_CODE_LENGTH } from "@/lib/validations/email-verification.validation";

const ALREADY_VERIFIED = "Your email is already verified.";
const CODE_GONE = "This code doesn't work anymore. Send a new one.";

export type EmailVerificationState = { email: string | null; hasActiveCode: boolean };

/** What the "Verify your email" card needs, or null when the email is already verified. */
export async function getEmailVerification(userId: string): Promise<EmailVerificationState | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      emailVerifiedAt: true,
      emailVerification: { select: { email: true, attempts: true, expiresAt: true } },
    },
  });
  if (!user || user.emailVerifiedAt) return null;

  const code = user.emailVerification;
  return {
    email: user.email,
    hasActiveCode:
      !!code &&
      code.email === user.email &&
      code.attempts < MAX_EMAIL_CODE_ATTEMPTS &&
      code.expiresAt.getTime() > Date.now(),
  };
}

async function assertCanSend(userId: string, email: string): Promise<void> {
  const last = await db.emailVerification.findUnique({
    where: { userId },
    select: { email: true, createdAt: true },
  });
  if (last?.email === email && Date.now() - last.createdAt.getTime() < EMAIL_CODE_RESEND_MS) {
    throw new AppError("RATE_LIMITED", "We just sent a code. Wait a minute before asking for another.");
  }
  await assertRateLimit(`email-code:user:${userId}`, RATE_LIMITS.emailCodeUser);
  await assertRateLimit(`email-code:address:${email}`, RATE_LIMITS.emailCodeAddress);
}

// Saves a new code, replacing the old one, and emails it. False when the email couldn't be sent.
async function issueCode(userId: string, email: string): Promise<boolean> {
  const code = randomInt(10 ** EMAIL_CODE_LENGTH).toString().padStart(EMAIL_CODE_LENGTH, "0");
  const codeHash = await hashSecret(code);
  const now = new Date();
  const fields = {
    email,
    codeHash,
    attempts: 0,
    expiresAt: new Date(now.getTime() + EMAIL_CODE_TTL_MS),
    createdAt: now,
  };
  await db.emailVerification.upsert({
    where: { userId },
    create: { userId, ...fields },
    update: fields,
  });

  const minutes = EMAIL_CODE_TTL_MS / 60_000;
  const ignore = "If you didn't ask for this, you can ignore this email.";
  try {
    await sendEmail({
      to: email,
      subject: "Your ShelfWatch verification code",
      text: `Your ShelfWatch code is ${code}. It works for ${minutes} minutes.\n\n${ignore}`,
      html: `<p>Your ShelfWatch code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p><p>It works for ${minutes} minutes.</p><p>${ignore}</p>`,
    });
    return true;
  } catch (error) {
    console.error("[email-verification] send failed", error);
    // Matched on the hash, so a newer code from a parallel request stays.
    await db.emailVerification.deleteMany({ where: { userId, codeHash } });
    return false;
  }
}

/** Emails a new code to the user's current, unverified address. */
export async function sendVerificationCode(userId: string): Promise<void> {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, emailVerifiedAt: true },
  });
  if (user.emailVerifiedAt) throw new AppError("CONFLICT", ALREADY_VERIFIED);
  if (!user.email) throw new AppError("CONFLICT", "Add an email to your account first.");

  await assertCanSend(userId, user.email);
  if (!(await issueCode(userId, user.email))) {
    throw new AppError("INTERNAL", "Couldn't send the email. Try again in a few minutes.");
  }
}

/** Checks a code and marks the address it was sent to as verified. */
export async function verifyEmailCode(userId: string, code: string): Promise<void> {
  // Counted before the code is compared, so parallel guesses can't pass the limit.
  const [claimed] = await db.emailVerification.updateManyAndReturn({
    where: {
      userId,
      attempts: { lt: MAX_EMAIL_CODE_ATTEMPTS },
      expiresAt: { gt: new Date() },
    },
    data: { attempts: { increment: 1 } },
    select: { email: true, codeHash: true, attempts: true },
  });
  if (!claimed) throw new AppError("CONFLICT", CODE_GONE);

  if (!(await verifySecret(code, claimed.codeHash))) {
    const left = MAX_EMAIL_CODE_ATTEMPTS - claimed.attempts;
    if (left <= 0) throw new AppError("CONFLICT", "Too many wrong codes. Send a new one.");
    const message = `Wrong code. ${left} ${left === 1 ? "try" : "tries"} left.`;
    throw new AppError("VALIDATION", message, { code: [message] });
  }

  await db.$transaction(async (tx) => {
    // The email must still be the one the code went to.
    const { count } = await tx.user.updateMany({
      where: { id: userId, email: claimed.email, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    });
    if (count === 0) throw new AppError("CONFLICT", CODE_GONE);
    await tx.emailVerification.deleteMany({ where: { userId } });
  });
}

/** Replaces an unverified email and sends a code to the new one. The email stays saved when sending fails. */
export async function changeUnverifiedEmail(
  userId: string,
  newEmail: string,
): Promise<{ sent: boolean }> {
  const email = newEmail.trim().toLowerCase();
  await assertCanSend(userId, email);

  // A taken email surfaces as P2002, which `createAction` maps to a field error.
  const { count } = await db.user.updateMany({
    where: { id: userId, emailVerifiedAt: null },
    data: { email },
  });
  if (count === 0) throw new AppError("CONFLICT", ALREADY_VERIFIED);

  return { sent: await issueCode(userId, email) };
}
