import "server-only";

import { db } from "@/lib/db";
import { AppError } from "@/lib/core/errors";
import { lockMember, type MemberActor } from "@/lib/store/members";

// The manager side of Forgot PIN (docs/auth-flow.md 4.6). Callers pass the actor from the session.

const openRequests = (storeId: string) => ({
  expiresAt: { gt: new Date() },
  user: { storeId, status: "ACTIVE" as const },
});

export type PinResetSummary = {
  userId: string;
  name: string;
  username: string;
  createdAt: Date;
  isNewPhone: boolean;
};

/** Open requests, oldest first. Leaves out the code: the manager has to read it off the phone. */
export async function listPinResets(storeId: string): Promise<PinResetSummary[]> {
  const rows = await db.pinResetRequest.findMany({
    where: openRequests(storeId),
    select: {
      userId: true,
      createdAt: true,
      newDeviceTokenHash: true,
      user: { select: { name: true, username: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(({ userId, createdAt, newDeviceTokenHash, user }) => ({
    userId,
    createdAt,
    isNewPhone: newDeviceTokenHash !== null,
    ...user,
  }));
}

/** How many PIN resets are waiting, for the Members tab badge. */
export async function countPinResets(storeId: string): Promise<number> {
  return db.pinResetRequest.count({ where: openRequests(storeId) });
}

/**
 * Makes the requested PIN the member's PIN, clears the lockout and signs them out. A new phone
 * becomes their only trusted one. `code` proves which phone the manager is looking at.
 */
export async function approvePinReset(
  actor: MemberActor,
  targetId: string,
  code: string,
): Promise<{ name: string }> {
  return db.$transaction(async (tx) => {
    const member = await lockMember(tx, actor.storeId, targetId);
    if (member.status !== "ACTIVE") {
      throw new AppError("CONFLICT", "This person isn't an active member.");
    }
    if (member.role === "MANAGER") {
      throw new AppError("FORBIDDEN", "Managers reset their PIN with their password.");
    }
    const now = new Date();
    const request = await tx.pinResetRequest.findUnique({ where: { userId: member.id } });
    if (!request || request.expiresAt <= now) {
      throw new AppError("CONFLICT", "This request is gone or ran out. Ask them to send it again.");
    }
    if (request.code !== code) {
      const message = "That code doesn't match. Check the code on their phone.";
      throw new AppError("CONFLICT", message, { code: [message] });
    }

    await tx.user.update({
      where: { id: member.id },
      data: { pinHash: request.pinHash, failedPinAttempts: 0, lockedUntil: null },
    });
    await tx.session.deleteMany({ where: { userId: member.id } });
    if (request.newDeviceTokenHash) {
      await tx.device.updateMany({
        where: { userId: member.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.device.create({
        data: {
          storeId: actor.storeId,
          userId: member.id,
          tokenHash: request.newDeviceTokenHash,
          approvedAt: now,
        },
      });
    }
    await tx.pinResetRequest.delete({ where: { userId: member.id } });
    return { name: member.name };
  });
}

/** Deletes the request. The old PIN and phones keep working. */
export async function rejectPinReset(
  actor: MemberActor,
  targetId: string,
): Promise<{ name: string }> {
  return db.$transaction(async (tx) => {
    const member = await lockMember(tx, actor.storeId, targetId);
    const { count } = await tx.pinResetRequest.deleteMany({ where: { userId: member.id } });
    if (count === 0) throw new AppError("CONFLICT", "This request was already handled.");
    return { name: member.name };
  });
}
