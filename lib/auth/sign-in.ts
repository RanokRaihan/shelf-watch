import "server-only";

import { MANAGER_TTL_MS, SESSION_TTL_MS } from "@/lib/auth/auth-config";
import { db } from "@/lib/db";
import { getClientIp } from "@/lib/core/client-ip";
import { AppError } from "@/lib/core/errors";
import { assertRateLimit, RATE_LIMITS } from "@/lib/core/rate-limit";
import { checkPassword } from "@/lib/auth/password-check";
import { assertGuest, setAuthCookies } from "@/lib/auth/session";
import { hashToken, newToken } from "@/lib/auth/tokens";
import type { SignInValues } from "@/lib/validations/sign-in.validation";

const WRONG = "Wrong username or password.";

// Password sign-in on a new browser (docs/auth-flow.md 4.12); every failure throws the same error.
export async function signInWithPassword({
  identifier,
  password,
}: SignInValues): Promise<void> {
  await assertGuest();
  const ip = await getClientIp();
  await assertRateLimit(`sign-in:ip:${ip}`, RATE_LIMITS.signInIp);

  const user = await db.user.findUnique({
    where: identifier.includes("@") ? { email: identifier } : { username: identifier },
    select: {
      id: true,
      storeId: true,
      status: true,
      passwordHash: true,
    },
  });

  const passwordHash = user?.status === "ACTIVE" ? user.passwordHash : null;
  const account = user && passwordHash ? { id: user.id, passwordHash } : null;
  if (!(await checkPassword(account, password, ip)) || !user) {
    throw new AppError("UNAUTHENTICATED", WRONG);
  }

  const now = Date.now();

  const deviceToken = newToken();
  const sessionToken = newToken();
  const at = new Date(now);

  await db.$transaction(async (tx) => {
    const device = await tx.device.create({
      data: {
        storeId: user.storeId,
        userId: user.id,
        tokenHash: hashToken(deviceToken),
        approvedAt: at,
        lastSeenAt: at,
      },
      select: { id: true },
    });
    await tx.session.create({
      data: {
        id: hashToken(sessionToken),
        userId: user.id,
        deviceId: device.id,
        lastActiveAt: at,
        expiresAt: new Date(now + SESSION_TTL_MS),
        managerUntil: new Date(now + MANAGER_TTL_MS),
      },
    });
  });

  await setAuthCookies({ deviceToken, sessionToken });
}
