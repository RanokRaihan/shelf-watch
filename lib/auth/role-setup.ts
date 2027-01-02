import "server-only";

import type { Role } from "@/app/generated/prisma/client";
import { MANAGER_TTL_MS } from "@/lib/auth/auth-config";
import { sendVerificationCode } from "@/lib/auth/email-verification";
import { hashSecret } from "@/lib/auth/passwords";
import { requireSession } from "@/lib/auth/session";
import { AppError } from "@/lib/core/errors";
import { logError } from "@/lib/core/log";
import { db } from "@/lib/db";
import { lockMember } from "@/lib/store/members";
import { applyRole } from "@/lib/store/roles";
import type { RoleSetupValues } from "@/lib/validations/role-setup.validation";

/**
 * The promoted person adds an email and password, and their new role starts (docs/auth-flow.md 4.11).
 * Never replaces an existing password, since a PIN is all this session proves.
 */
export async function finishRoleSetup({
  email,
  password,
}: RoleSetupValues): Promise<{ role: Role }> {
  const { user, session } = await requireSession();
  const passwordHash = await hashSecret(password);

  const role = await db.$transaction(async (tx) => {
    const member = await lockMember(tx, user.storeId, user.id);
    const change = await tx.roleChange.findFirst({
      where: {
        userId: user.id,
        appliedAt: null,
        cancelledAt: null,
        user: { status: "ACTIVE", passwordHash: null },
      },
      select: { id: true, toRole: true },
      orderBy: { createdAt: "desc" },
    });
    if (!change || member.status !== "ACTIVE") {
      throw new AppError("CONFLICT", "This promotion isn't open anymore. Ask your manager.");
    }

    const now = new Date();
    await tx.user.update({
      where: { id: user.id },
      data: { email, emailVerifiedAt: null, passwordHash },
    });
    await applyRole(tx, user.id, change.toRole);
    await tx.roleChange.update({ where: { id: change.id }, data: { appliedAt: now } });
    // They just typed their password. updateMany, since the session may have ended meanwhile.
    await tx.session.updateMany({
      where: { id: session.id },
      data: { managerUntil: new Date(now.getTime() + MANAGER_TTL_MS) },
    });
    return change.toRole;
  });

  // The role is saved either way; the manage card can send another code.
  await sendVerificationCode(user.id).catch((error) =>
    logError("[role-setup] verification email failed", error),
  );
  return { role };
}
