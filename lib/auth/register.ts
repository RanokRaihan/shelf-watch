import "server-only";

import { MANAGER_TTL_MS, SESSION_TTL_MS } from "@/lib/auth/auth-config";
import { logError } from "@/lib/core/log";
import { db } from "@/lib/db";
import { sendVerificationCode } from "@/lib/auth/email-verification";
import { hashSecret } from "@/lib/auth/passwords";
import { getClientIp } from "@/lib/core/client-ip";
import { assertRateLimit, RATE_LIMITS } from "@/lib/core/rate-limit";
import { assertGuest, setAuthCookies } from "@/lib/auth/session";
import { hashToken, newToken } from "@/lib/auth/tokens";
import type { RegisterValues } from "@/lib/validations/register.validation";

export type RegisteredManager = { name: string; storeName: string };

/**
 * Signup (docs/auth-flow.md 4.1). In one transaction: creates the store and
 * its manager (ACTIVE), trusts this phone as an approved Device, and starts a
 * Session. The manager just typed their password, so the session starts with
 * manager access. Then sets `sw_device` and `sw_session`.
 *
 * A taken username, email or phone surfaces as Prisma P2002, which
 * `createAction` maps to a CONFLICT with field errors. Nothing is saved and no
 * cookie is set in that case. Refused with FORBIDDEN when this phone is
 * already signed in or has a trusted or pending device.
 */
export async function registerManager(
  values: RegisterValues,
): Promise<RegisteredManager> {
  // A phone that is signed in or already trusted can't start another store:
  // that would add a second Device and overwrite its `sw_device` cookie.
  await assertGuest();
  await assertRateLimit(`register:ip:${await getClientIp()}`, RATE_LIMITS.register);

  const [passwordHash, pinHash] = await Promise.all([
    hashSecret(values.password),
    hashSecret(values.pin),
  ]);

  const deviceToken = newToken();
  const sessionToken = newToken();

  const manager = await db.$transaction(async (tx) => {
    const now = new Date();

    const store = await tx.store.create({
      data: {
        name: values.storeName,
        location: values.location || null,
        timezone: values.timezone,
        users: {
          create: {
            name: values.name,
            // Stored lowercase so the unique index is case-insensitive.
            username: values.username.trim().toLowerCase(),
            email: values.email.trim().toLowerCase(),
            // Already E.164 from `phoneSchema`.
            phone: values.phone,
            passwordHash,
            pinHash,
            role: "MANAGER",
            status: "ACTIVE",
            approvedAt: now,
          },
        },
      },
      select: { id: true, name: true, users: { select: { id: true, name: true } } },
    });
    const user = store.users[0];

    const device = await tx.device.create({
      data: {
        storeId: store.id,
        userId: user.id,
        tokenHash: hashToken(deviceToken),
        approvedAt: now,
        lastSeenAt: now,
      },
      select: { id: true },
    });

    await tx.session.create({
      data: {
        id: hashToken(sessionToken),
        userId: user.id,
        deviceId: device.id,
        lastActiveAt: now,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
        managerUntil: new Date(now.getTime() + MANAGER_TTL_MS),
      },
    });

    return { id: user.id, name: user.name, storeName: store.name };
  });

  await setAuthCookies({ deviceToken, sessionToken });
  // The account exists either way; the manage card can send another code.
  await sendVerificationCode(manager.id).catch((error) =>
    logError("[register] verification email failed", error),
  );
  return { name: manager.name, storeName: manager.storeName };
}
