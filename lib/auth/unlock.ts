import "server-only";

import { cookies } from "next/headers";

import { DEVICE_COOKIE, SESSION_TTL_MS } from "@/lib/auth/auth-config";
import { db } from "@/lib/db";
import { AppError } from "@/lib/core/errors";
import { lockedMessage, recordFailedPin } from "@/lib/auth/lockout";
import { verifySecret } from "@/lib/auth/passwords";
import { getSession, isDeviceExpired, setAuthCookies } from "@/lib/auth/session";
import { hashToken, newToken } from "@/lib/auth/tokens";
import type { UnlockValues } from "@/lib/validations/unlock.validation";

const NOT_TRUSTED = "This phone can't be unlocked right now. Ask your manager.";

/** The trusted device behind `sw_device` and its ACTIVE user. Throws FORBIDDEN otherwise. */
export async function requireTrustedDevice() {
  const deviceToken = (await cookies()).get(DEVICE_COOKIE)?.value;
  const device = deviceToken
    ? await db.device.findUnique({
        where: { tokenHash: hashToken(deviceToken) },
        select: {
          id: true,
          approvedAt: true,
          revokedAt: true,
          lastSeenAt: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              role: true,
              status: true,
              pinHash: true,
              passwordHash: true,
              lockedUntil: true,
            },
          },
        },
      })
    : null;

  if (
    !deviceToken ||
    !device ||
    device.revokedAt ||
    !device.approvedAt ||
    device.user.status !== "ACTIVE" ||
    isDeviceExpired(device)
  ) {
    throw new AppError("FORBIDDEN", NOT_TRUSTED);
  }
  return { deviceToken, device };
}

/**
 * Replaces any old session on this phone with a new one (no manager access: that needs the
 * password), clears the PIN lockout and any open PIN reset request, and sets both cookies.
 */
export async function startDeviceSession(
  { deviceToken, device }: Awaited<ReturnType<typeof requireTrustedDevice>>,
  changes: { pinHash?: string } = {},
): Promise<void> {
  const sessionToken = newToken();
  const at = new Date();
  const userId = device.user.id;

  await db.$transaction([
    db.user.update({
      where: { id: userId },
      data: { ...changes, failedPinAttempts: 0, lockedUntil: null },
    }),
    db.pinResetRequest.deleteMany({ where: { userId } }),
    // One session per phone: drop any ended or stale one first.
    db.session.deleteMany({ where: { deviceId: device.id } }),
    db.session.create({
      data: {
        id: hashToken(sessionToken),
        userId,
        deviceId: device.id,
        lastActiveAt: at,
        expiresAt: new Date(at.getTime() + SESSION_TTL_MS),
      },
    }),
    db.device.update({ where: { id: device.id }, data: { lastSeenAt: at } }),
  ]);

  // Same device token, fresh 90-day max age ("renewed on use").
  await setAuthCookies({ deviceToken, sessionToken });
}

/**
 * PIN unlock (docs/auth-flow.md 4.4). The PIN only works on a trusted phone:
 * the `sw_device` cookie picks the user, so nobody types a username here.
 *
 * Wrong PINs are counted on the server (`failedPinAttempts`). Every
 * `MAX_FAILED_ATTEMPTS` wrong tries set `lockedUntil`, growing 1, 5, 15 min.
 * While locked, the PIN isn't even checked.
 *
 * Does nothing if this phone already has a valid session.
 */
export async function unlockWithPin({ pin }: UnlockValues): Promise<void> {
  if (await getSession()) return;

  const trusted = await requireTrustedDevice();
  const { user } = trusted.device;
  const now = Date.now();

  if (user.lockedUntil && user.lockedUntil.getTime() > now) {
    const message = lockedMessage(user.lockedUntil, now, "PIN");
    throw new AppError("FORBIDDEN", message, { pin: [message] });
  }

  if (!(await verifySecret(pin, user.pinHash))) {
    const failure = await recordFailedPin(user.id, now);
    throw new AppError(failure.code, failure.message, { pin: [failure.message] });
  }

  await startDeviceSession(trusted);
}
