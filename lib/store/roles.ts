import "server-only";

import type { Prisma, Role } from "@/app/generated/prisma/client";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/core/errors";
import { db } from "@/lib/db";
import { cancelOpenRoleChange, lockMember, type MemberActor } from "@/lib/store/members";

// Changing roles (docs/auth-flow.md 4.11). Callers pass the actor from the session.

type Tx = Prisma.TransactionClient;

// One role change per store at a time, so two managers demoting each other can't leave the store
// without one. NO KEY, or it would deadlock with inserts that reference the store.
async function lockRoles(tx: Tx, actor: MemberActor): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Store" WHERE id = ${actor.storeId} FOR NO KEY UPDATE`;
  const current = await tx.user.findFirst({
    where: { id: actor.userId, storeId: actor.storeId, status: "ACTIVE" },
    select: { role: true },
  });
  // The page guard ran before the lock; the actor may have been demoted since.
  if (!current || !can(current.role, "members.changeRole")) {
    throw new AppError("FORBIDDEN", "Only a manager can do that.");
  }
}

/** Sets the role and clears what no longer fits it. Lock the member first. */
export async function applyRole(tx: Tx, userId: string, role: Role): Promise<void> {
  await tx.user.update({ where: { id: userId }, data: { role } });
  if (role === "MANAGER") {
    // Managers reset their PIN with their password, so nobody could approve this anymore.
    await tx.pinResetRequest.deleteMany({ where: { userId } });
  }
  if (!can(role, "manage.open")) {
    await tx.session.updateMany({ where: { userId }, data: { managerUntil: null } });
  }
  if (!can(role, "pullTexts.receive")) {
    await tx.user.update({ where: { id: userId }, data: { pullTexts: false } });
    await tx.phoneVerification.deleteMany({ where: { userId } });
  }
}

/**
 * Gives a member another role. `applied` is false when they have no password yet: the change then
 * waits until they add one (`finishRoleSetup()`), and their current role stays.
 */
export async function changeMemberRole(
  actor: MemberActor,
  targetId: string,
  role: Role,
): Promise<{ name: string; applied: boolean }> {
  return db.$transaction(async (tx) => {
    await lockRoles(tx, actor);
    const member = await lockMember(tx, actor.storeId, targetId);
    if (member.status !== "ACTIVE") {
      throw new AppError("CONFLICT", "This person isn't an active member.");
    }
    if (member.role === role) throw new AppError("CONFLICT", "They already have that role.");

    if (member.role === "MANAGER") {
      const others = await tx.user.count({
        where: {
          storeId: actor.storeId,
          id: { not: member.id },
          role: "MANAGER",
          status: "ACTIVE",
          passwordHash: { not: null },
        },
      });
      if (others === 0) {
        throw new AppError(
          "CONFLICT",
          "You're the only manager. Make someone else a manager first.",
        );
      }
    }

    const { passwordHash } = await tx.user.findUniqueOrThrow({
      where: { id: member.id },
      select: { passwordHash: true },
    });
    const applied = passwordHash !== null || !can(role, "manage.open");

    await cancelOpenRoleChange(tx, member.id);
    await tx.roleChange.create({
      data: {
        storeId: actor.storeId,
        userId: member.id,
        changedById: actor.userId,
        fromRole: member.role,
        toRole: role,
        appliedAt: applied ? new Date() : null,
      },
    });
    if (applied) await applyRole(tx, member.id, role);
    return { name: member.name, applied };
  });
}

/** Withdraws a change that still waits for the member to add a password. */
export async function cancelRoleChange(
  actor: MemberActor,
  targetId: string,
): Promise<{ name: string }> {
  return db.$transaction(async (tx) => {
    await lockRoles(tx, actor);
    const member = await lockMember(tx, actor.storeId, targetId);
    if ((await cancelOpenRoleChange(tx, member.id)) === 0) {
      throw new AppError("CONFLICT", "Nothing is waiting for this person anymore.");
    }
    return { name: member.name };
  });
}

const openSelect = { id: true, toRole: true, changedBy: { select: { name: true } } } as const;

export type OpenRoleChange = Prisma.RoleChangeGetPayload<{ select: typeof openSelect }>;

/** The change waiting for this person to add a password, or null. */
export async function getOpenRoleChange(userId: string): Promise<OpenRoleChange | null> {
  return db.roleChange.findFirst({
    where: { userId, appliedAt: null, cancelledAt: null },
    select: openSelect,
    orderBy: { createdAt: "desc" },
  });
}

const historySelect = {
  id: true,
  fromRole: true,
  toRole: true,
  createdAt: true,
  appliedAt: true,
  cancelledAt: true,
  changedBy: { select: { name: true } },
} as const;

export type RoleHistoryEntry = Prisma.RoleChangeGetPayload<{ select: typeof historySelect }>;

/** A member's latest role changes, newest first. Only for someone with `members.changeRole`. */
export async function listRoleChanges(
  storeId: string,
  userId: string,
): Promise<RoleHistoryEntry[]> {
  return db.roleChange.findMany({
    where: { storeId, userId },
    select: historySelect,
    orderBy: { createdAt: "desc" },
    take: 10,
  });
}
