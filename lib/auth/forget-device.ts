import "server-only";

import { cookies } from "next/headers";

import { DEVICE_COOKIE, SESSION_COOKIE } from "@/lib/auth/auth-config";
import { hashToken } from "@/lib/auth/tokens";
import { db } from "@/lib/db";

// The device in `sw_device`, or the session's device when that cookie is missing.
async function findThisDevice(deviceToken?: string, sessionToken?: string) {
  const select = { id: true, userId: true } as const;
  const device = deviceToken
    ? await db.device.findUnique({ where: { tokenHash: hashToken(deviceToken) }, select })
    : null;
  if (device || !sessionToken) return device;
  return db.device.findFirst({
    where: { sessions: { some: { id: hashToken(sessionToken) } } },
    select,
  });
}

/** Revokes the phone that calls it and clears its cookies (docs/auth-flow.md 4.14). Needs no session. */
export async function forgetDevice(): Promise<void> {
  const jar = await cookies();
  const device = await findThisDevice(
    jar.get(DEVICE_COOKIE)?.value,
    jar.get(SESSION_COOKIE)?.value,
  );

  if (device) {
    const { id, userId } = device;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      await tx.device.updateMany({
        where: { id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.session.deleteMany({ where: { deviceId: id } });
      // A request from a trusted phone may have come from this one.
      await tx.pinResetRequest.deleteMany({ where: { userId, newDeviceTokenHash: null } });
    });
  }

  jar.delete(SESSION_COOKIE);
  jar.delete(DEVICE_COOKIE);
}
