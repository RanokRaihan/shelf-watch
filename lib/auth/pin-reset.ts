import "server-only";

import { randomInt } from "node:crypto";

import { after } from "next/server";

import type { Prisma } from "@/app/generated/prisma/client";
import { PIN_RESET_TTL_MS } from "@/lib/auth/auth-config";
import { findActiveInvite, INVALID_LINK } from "@/lib/auth/join";
import { checkPassword } from "@/lib/auth/password-check";
import { hashSecret } from "@/lib/auth/passwords";
import { assertGuest, setDeviceCookie } from "@/lib/auth/session";
import { hashToken, newToken } from "@/lib/auth/tokens";
import { requireTrustedDevice, startDeviceSession } from "@/lib/auth/unlock";
import { getClientIp } from "@/lib/core/client-ip";
import { AppError } from "@/lib/core/errors";
import { logError } from "@/lib/core/log";
import { assertRateLimit, hitRateLimit, RATE_LIMITS } from "@/lib/core/rate-limit";
import { db } from "@/lib/db";
import {
  RESET_CODE_LENGTH,
  type NewPhonePinResetValues,
} from "@/lib/validations/pin-reset.validation";

// Forgot PIN (docs/auth-flow.md 4.6). The manager side is lib/store/pin-resets.ts.

const newCode = () =>
  randomInt(10 ** RESET_CODE_LENGTH).toString().padStart(RESET_CODE_LENGTH, "0");

type Request = { userId: string; pinHash: string; code: string; newDeviceTokenHash: string | null };

// Replaces the user's open request, except that a new phone can't push out one from a trusted phone.
async function saveRequest({ userId, ...request }: Request): Promise<void> {
  const now = new Date();
  const fields: Omit<Prisma.PinResetRequestUncheckedCreateInput, "userId"> = {
    ...request,
    createdAt: now,
    expiresAt: new Date(now.getTime() + PIN_RESET_TTL_MS),
  };
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    if (request.newDeviceTokenHash) {
      const trusted = await tx.pinResetRequest.count({
        where: { userId, newDeviceTokenHash: null, expiresAt: { gt: now } },
      });
      if (trusted > 0) return;
    }
    await tx.pinResetRequest.upsert({
      where: { userId },
      create: { userId, ...fields },
      update: fields,
    });
  });
}

/** A colleague on their trusted phone asks for a new PIN. It works once a manager approves. */
export async function requestPinReset(pin: string): Promise<void> {
  const { device } = await requireTrustedDevice();
  const { user } = device;
  if (user.role === "MANAGER") {
    throw new AppError("FORBIDDEN", "Use your password to set a new PIN.");
  }
  await assertRateLimit(`pin-reset:user:${user.id}`, RATE_LIMITS.pinResetUser);
  await saveRequest({
    userId: user.id,
    pinHash: await hashSecret(pin),
    code: newCode(),
    newDeviceTokenHash: null,
  });
}

/** Withdraws the request made on this trusted phone. */
export async function cancelPinReset(): Promise<void> {
  const { device } = await requireTrustedDevice();
  await db.pinResetRequest.deleteMany({
    where: { userId: device.user.id, newDeviceTokenHash: null },
  });
}

/**
 * The same request from a phone with no device token, through the store QR. Every username gets a
 * code and a device cookie, so the public QR can't be used to find usernames. The device itself is
 * created only on approval.
 */
export async function requestPinResetOnNewPhone(
  values: NewPhonePinResetValues,
): Promise<{ code: string }> {
  await assertGuest();
  await assertRateLimit(`pin-reset:ip:${await getClientIp()}`, RATE_LIMITS.pinResetIp);
  await assertRateLimit(`pin-reset:token:${values.token}`, RATE_LIMITS.pinResetToken);

  const invite = await findActiveInvite(db, values.token);
  if (!invite) throw new AppError("NOT_FOUND", INVALID_LINK);

  const pinHash = await hashSecret(values.pin);
  const deviceToken = newToken();
  const code = newCode();
  await setDeviceCookie(deviceToken);

  // After the response, so its timing doesn't show whether the username exists.
  after(async () => {
    try {
      const user = await db.user.findFirst({
        where: {
          username: values.username.trim().toLowerCase(),
          storeId: invite.storeId,
          status: "ACTIVE",
          role: { not: "MANAGER" },
        },
        select: { id: true },
      });
      if (!user) return;
      if (!(await hitRateLimit(`pin-reset:new-phone:${user.id}`, RATE_LIMITS.pinResetNewPhone))) return;
      await saveRequest({
        userId: user.id,
        pinHash,
        code,
        newDeviceTokenHash: hashToken(deviceToken),
      });
    } catch (error) {
      logError("[pin-reset] request failed", error);
    }
  });

  return { code };
}

/** Someone with a password sets a new PIN on their trusted phone. Starts a session without manager access. */
export async function resetPinWithPassword(password: string, pin: string): Promise<void> {
  const trusted = await requireTrustedDevice();
  const { user } = trusted.device;
  const ip = await getClientIp();
  await assertRateLimit(`sign-in:ip:${ip}`, RATE_LIMITS.signInIp);

  const { passwordHash } = user;
  if (!(await checkPassword(passwordHash ? { id: user.id, passwordHash } : null, password, ip))) {
    const message = "Wrong password. After 5 wrong tries, wait 15 minutes.";
    throw new AppError("UNAUTHENTICATED", message, { password: [message] });
  }
  await startDeviceSession(trusted, { pinHash: await hashSecret(pin) });
}
