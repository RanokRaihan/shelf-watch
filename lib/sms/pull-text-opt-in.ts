import "server-only";

import { randomInt } from "node:crypto";

import type { Prisma, Role } from "@/app/generated/prisma/client";
import { hashSecret, verifySecret } from "@/lib/auth/passwords";
import { can } from "@/lib/auth/permissions";
import { getClientIp } from "@/lib/core/client-ip";
import { AppError } from "@/lib/core/errors";
import { assertRateLimit, hitRateLimit, RATE_LIMITS } from "@/lib/core/rate-limit";
import { db } from "@/lib/db";
import { formatPhone } from "@/lib/format/phone";
import { PULL_TEXT_CONSENT } from "@/lib/sms/pull-text-consent";
import {
  MAX_PHONE_CODE_ATTEMPTS,
  PHONE_CODE_RESEND_MS,
  PHONE_CODE_TTL_MS,
} from "@/lib/sms/sms-config";
import { reserveText, sendReservedText } from "@/lib/sms/text-log";
import { EMAIL_CODE_LENGTH as CODE_LENGTH } from "@/lib/validations/email-verification.validation";

// People turning on their own daily pull text. `userId` always comes from the session.

type Tx = Prisma.TransactionClient;

const ALL_ROLES: Role[] = ["MANAGER", "MODERATOR", "ASSOCIATE"];
export const RECEIVING_ROLES = ALL_ROLES.filter((role) => can(role, "pullTexts.receive"));

const CODE_GONE = "This code doesn't work anymore. Send a new one.";
const NOT_ALLOWED = "Only active managers and moderators can get texts.";

/** Who really gets the daily text: the switch is on and the number on the account is the verified one. */
export function gettingPullTexts() {
  return {
    status: "ACTIVE",
    role: { in: RECEIVING_ROLES },
    pullTexts: true,
    verifiedPhone: { equals: db.user.fields.phone },
  } satisfies Prisma.UserWhereInput;
}

/** What to do after replying STOP. */
export function restartHelp(): string {
  const from = process.env.TWILIO_FROM?.trim();
  return `Text START to ${from ? formatPhone(from) : "the number our texts come from"}`;
}

export type OwnPullTexts = {
  phone: string;
  on: boolean;
  isVerified: boolean;
  needsEmail: boolean;
  hasActiveCode: boolean;
  repliedStop: boolean;
  storeHasSendTime: boolean;
};

export async function getOwnPullTexts(userId: string): Promise<OwnPullTexts> {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      phone: true,
      verifiedPhone: true,
      emailVerifiedAt: true,
      pullTexts: true,
      store: { select: { pullTextMinute: true } },
      phoneVerification: { select: { phone: true, attempts: true, expiresAt: true } },
      textMessages: {
        where: { kind: "PULL_TEXT" },
        select: { status: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });
  const isVerified = user.verifiedPhone === user.phone;
  const on = user.pullTexts && isVerified;
  const code = user.phoneVerification;
  return {
    phone: user.phone,
    on,
    isVerified,
    needsEmail: !isVerified && !user.emailVerifiedAt,
    hasActiveCode:
      !on &&
      !!code &&
      code.phone === user.phone &&
      code.attempts < MAX_PHONE_CODE_ATTEMPTS &&
      code.expiresAt.getTime() > Date.now(),
    repliedStop: user.textMessages[0]?.status === "OPTED_OUT",
    storeHasSendTime: user.store.pullTextMinute !== null,
  };
}

// Turns texts on and saves the consent. The number must still be on the account, and the role still allowed.
async function turnOn(tx: Tx, userId: string, phone: string): Promise<boolean> {
  const { count } = await tx.user.updateMany({
    where: { id: userId, phone, status: "ACTIVE", role: { in: RECEIVING_ROLES } },
    data: { pullTexts: true, verifiedPhone: phone },
  });
  if (count === 0) return false;
  await tx.pullTextConsent.create({ data: { userId, phone, wording: PULL_TEXT_CONSENT } });
  await tx.phoneVerification.deleteMany({ where: { userId } });
  return true;
}

async function assertCanSendCode(userId: string, phone: string): Promise<void> {
  const last = await db.phoneVerification.findUnique({
    where: { userId },
    select: { phone: true, createdAt: true },
  });
  if (last?.phone === phone && Date.now() - last.createdAt.getTime() < PHONE_CODE_RESEND_MS) {
    throw new AppError("RATE_LIMITED", "We just sent a code. Wait a minute before asking for another.");
  }
  for (const key of [`phone-code:user:${userId}`, `phone-code:number:${phone}`]) {
    if (!(await hitRateLimit(key, RATE_LIMITS.phoneCodeHour))) {
      throw new AppError("RATE_LIMITED", "Too many codes. Wait an hour and try again.");
    }
    if (!(await hitRateLimit(`${key}:day`, RATE_LIMITS.phoneCodeDay))) {
      throw new AppError("RATE_LIMITED", "Too many codes today. Try again tomorrow.");
    }
  }
  // Before the app-wide limit, so one person's refused tries don't use it up.
  if (!(await hitRateLimit(`phone-code:ip:${await getClientIp()}`, RATE_LIMITS.phoneCodeIp))) {
    throw new AppError("RATE_LIMITED", "Too many codes today. Try again tomorrow.");
  }
  if (!(await hitRateLimit("phone-code:app", RATE_LIMITS.phoneCodeApp))) {
    throw new AppError("RATE_LIMITED", "We can't send more codes today. Try again tomorrow.");
  }
}

async function sendCode(storeId: string, userId: string, phone: string): Promise<void> {
  await assertCanSendCode(userId, phone);

  const now = new Date();
  const reservation = await reserveText(
    { storeId, userId, kind: "PHONE_CODE", day: null, segments: 1 },
    now,
  );
  if (reservation.status !== "reserved") {
    throw new AppError(
      "CONFLICT",
      "We can't send more codes: this month's text limit for codes was reached. Try again next month.",
    );
  }

  const code = randomInt(10 ** CODE_LENGTH).toString().padStart(CODE_LENGTH, "0");
  const codeHash = await hashSecret(code);
  const fields = {
    phone,
    codeHash,
    attempts: 0,
    expiresAt: new Date(now.getTime() + PHONE_CODE_TTL_MS),
    createdAt: now,
  };
  await db.phoneVerification.upsert({
    where: { userId },
    create: { userId, ...fields },
    update: fields,
  });

  const minutes = PHONE_CODE_TTL_MS / 60_000;
  const body = `ShelfWatch: your code is ${code}. It expires in ${minutes} minutes. Do not share it with anyone.`;
  const status = await sendReservedText(reservation.id, phone, body);
  if (status === "SENT") return;

  // Matched on the hash, so a newer code from a parallel request stays.
  await db.phoneVerification.deleteMany({ where: { userId, codeHash } });
  if (status === "OPTED_OUT") {
    throw new AppError("CONFLICT", `This number replied STOP before. ${restartHelp()}, then try again.`);
  }
  throw new AppError("INTERNAL", "Couldn't send the code. Try again in a few minutes.");
}

/** Turns on the person's own texts. An unverified number gets a code first (only with a verified email), and texts stay off until it's entered. */
export async function turnOnOwnPullTexts(userId: string): Promise<{ status: "on" | "code-sent" }> {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      storeId: true,
      phone: true,
      verifiedPhone: true,
      emailVerifiedAt: true,
      pullTexts: true,
      status: true,
      role: true,
    },
  });
  if (user.status !== "ACTIVE" || !RECEIVING_ROLES.includes(user.role)) {
    throw new AppError("FORBIDDEN", NOT_ALLOWED);
  }
  if (!user.phone) throw new AppError("CONFLICT", "Add your phone number first.");

  if (user.verifiedPhone === user.phone) {
    if (user.pullTexts) return { status: "on" };
    if (!(await db.$transaction((tx) => turnOn(tx, userId, user.phone)))) {
      throw new AppError("CONFLICT", "Something changed on your account. Try again.");
    }
    return { status: "on" };
  }
  if (!user.emailVerifiedAt) {
    throw new AppError("CONFLICT", "Verify your email first, then turn on texts.");
  }
  await sendCode(user.storeId, userId, user.phone);
  return { status: "code-sent" };
}

/** Checks the code, then marks the number verified and turns texts on. */
export async function confirmPhoneCode(userId: string, code: string): Promise<void> {
  // Counted before the code is compared, so parallel guesses can't pass the limit.
  const [claimed] = await db.phoneVerification.updateManyAndReturn({
    where: {
      userId,
      attempts: { lt: MAX_PHONE_CODE_ATTEMPTS },
      expiresAt: { gt: new Date() },
    },
    data: { attempts: { increment: 1 } },
    select: { phone: true, codeHash: true, attempts: true },
  });
  if (!claimed) throw new AppError("CONFLICT", CODE_GONE);

  if (!(await verifySecret(code, claimed.codeHash))) {
    const left = MAX_PHONE_CODE_ATTEMPTS - claimed.attempts;
    if (left <= 0) throw new AppError("CONFLICT", "Too many wrong codes. Send a new one.");
    const message = `Wrong code. ${left} ${left === 1 ? "try" : "tries"} left.`;
    throw new AppError("VALIDATION", message, { code: [message] });
  }

  await db.$transaction(async (tx) => {
    // Used up or cancelled while the code was being compared.
    const { count } = await tx.phoneVerification.deleteMany({
      where: { userId, codeHash: claimed.codeHash, expiresAt: { gt: new Date() } },
    });
    if (count === 0 || !(await turnOn(tx, userId, claimed.phone))) {
      throw new AppError("CONFLICT", CODE_GONE);
    }
  });
}

/** Turns off the person's own texts and cancels a waiting code. */
export async function turnOffOwnPullTexts(userId: string): Promise<void> {
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { pullTexts: false } }),
    // Expired, not deleted, so cancelling doesn't skip the wait before the next code.
    db.phoneVerification.updateMany({ where: { userId }, data: { expiresAt: new Date() } }),
  ]);
}

/** Saves a new number for the person. It isn't verified, so their texts go off. */
export async function changeOwnPhone(userId: string, phone: string): Promise<void> {
  await assertRateLimit(`phone-change:${userId}`, RATE_LIMITS.phoneChangeUser);
  await db.$transaction(async (tx) => {
    // A taken number surfaces as P2002, which `createAction` maps to a field error.
    const { count } = await tx.user.updateMany({
      where: { id: userId, phone: { not: phone } },
      data: { phone, verifiedPhone: null, pullTexts: false },
    });
    if (count > 0) await tx.phoneVerification.deleteMany({ where: { userId } });
  });
}
