import "server-only";

import type { Prisma, Role, UserStatus } from "@/app/generated/prisma/client";
import { IDLE_TIMEOUT_MS } from "@/lib/auth/auth-config";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { AppError } from "@/lib/core/errors";

/**
 * Store members for the Members page: approve or reject join
 * requests (docs/auth-flow.md 4.3) and remove people (4.9).
 *
 * Callers pass the store and acting user from the session (`requirePermission()`),
 * never from client input. Every lookup is scoped by `storeId`, so a user id
 * from another store behaves as if it doesn't exist.
 */
export type MemberActor = { storeId: string; userId: string; deviceId: string };

type Tx = Prisma.TransactionClient;

const memberSelect = {
  id: true,
  name: true,
  username: true,
  role: true,
  status: true,
  createdAt: true,
  approvedAt: true,
} as const;

export type MemberSummary = Prisma.UserGetPayload<{ select: typeof memberSelect }>;

export type MemberGroups = {
  pending: MemberSummary[];
  active: MemberSummary[];
  removed: MemberSummary[];
};

/** Everyone in the store, grouped by status and sorted by name. */
export async function listMembers(storeId: string): Promise<MemberGroups> {
  const users = await db.user.findMany({
    where: { storeId },
    select: memberSelect,
    orderBy: [{ name: "asc" }, { username: "asc" }],
  });
  return {
    pending: users.filter((u) => u.status === "PENDING"),
    active: users.filter((u) => u.status === "ACTIVE"),
    removed: users.filter((u) => u.status === "DISABLED"),
  };
}

/** How many join requests are waiting, for the Members tab badge. */
export async function countPendingMembers(storeId: string): Promise<number> {
  return db.user.count({ where: { storeId, status: "PENDING" } });
}

const memberDetailSelect = {
  ...memberSelect,
  phone: true,
  email: true,
} as const;

const memberDeviceSelect = {
  id: true,
  label: true,
  createdAt: true,
  lastSeenAt: true,
  approvedAt: true,
  revokedAt: true,
} as const;

export type MemberPhone = Prisma.DeviceGetPayload<{ select: typeof memberDeviceSelect }>;

export type MemberDetail = Prisma.UserGetPayload<{ select: typeof memberDetailSelect }>;

/** One member of the store with contact details, or null. */
export async function getMember(
  storeId: string,
  targetId: string,
): Promise<MemberDetail | null> {
  return db.user.findFirst({
    where: { id: targetId, storeId },
    select: memberDetailSelect,
  });
}

/** A member's phones, newest first. Only for the member or someone with `devices.manageOthers`. */
export async function listMemberPhones(storeId: string, targetId: string): Promise<MemberPhone[]> {
  return db.device.findMany({
    where: { userId: targetId, user: { storeId } },
    select: memberDeviceSelect,
    orderBy: { createdAt: "desc" },
  });
}

export type ActiveSession = {
  deviceId: string;
  deviceLabel: string | null;
  createdAt: Date;
  lastActiveAt: Date;
  expiresAt: Date;
  /** Manager access is current on this session (password in the last 15 min). */
  hasManagerAccess: boolean;
  /** The session the viewer is using right now. */
  isCurrent: boolean;
};

/**
 * A member's sessions that would still pass `getSession()` right now: not
 * expired, not idle, on an approved and unrevoked device, user ACTIVE. Ended
 * sessions are deleted lazily on their next request, so stale rows can still
 * exist and are filtered out here. Session ids (token hashes) never leave
 * this function; `currentSessionId` only marks the viewer's own session.
 */
export async function listActiveSessions(
  storeId: string,
  targetId: string,
  currentSessionId: string,
  now: Date = new Date(),
): Promise<ActiveSession[]> {
  const rows = await db.session.findMany({
    where: {
      userId: targetId,
      user: { storeId, status: "ACTIVE" },
      expiresAt: { gt: now },
      lastActiveAt: { gt: new Date(now.getTime() - IDLE_TIMEOUT_MS) },
      device: { approvedAt: { not: null }, revokedAt: null },
    },
    select: {
      id: true,
      createdAt: true,
      lastActiveAt: true,
      expiresAt: true,
      managerUntil: true,
      deviceId: true,
      device: { select: { label: true } },
    },
    orderBy: { lastActiveAt: "desc" },
  });
  return rows.map((row) => ({
    deviceId: row.deviceId,
    deviceLabel: row.device.label,
    createdAt: row.createdAt,
    lastActiveAt: row.lastActiveAt,
    expiresAt: row.expiresAt,
    hasManagerAccess: row.managerUntil !== null && row.managerUntil > now,
    isCurrent: row.id === currentSessionId,
  }));
}

export type MemberActionSet = {
  /** Approve or reject their join request. */
  canApprove: boolean;
  /** Roles they can be given. On yourself this is stepping down. */
  roles: Role[];
  canRemove: boolean;
};

const ROLES = ["MANAGER", "MODERATOR", "ASSOCIATE"] as const satisfies readonly Role[];

/** Which actions the viewer may take on a member. */
export function memberActions(
  actor: { id: string; role: Role },
  member: { id: string; role: Role; status: UserStatus },
): MemberActionSet {
  const isYou = member.id === actor.id;
  const isActive = member.status === "ACTIVE";
  return {
    canApprove: !isYou && member.status === "PENDING" && can(actor.role, "members.approve"),
    roles:
      isActive && can(actor.role, "members.changeRole")
        ? ROLES.filter((role) => role !== member.role)
        : [],
    canRemove:
      !isYou && isActive && member.role !== "MANAGER" && can(actor.role, "members.remove"),
  };
}

type LockedMember = { id: string; name: string; role: Role; status: UserStatus };

// Locks the target's row for the rest of the transaction, so an Approve and a
// Reject (or two managers) on the same person can't both go through.
export async function lockMember(
  tx: Tx,
  storeId: string,
  targetId: string,
): Promise<LockedMember> {
  const rows = await tx.$queryRaw<LockedMember[]>`
    SELECT id, name, role, status FROM "User"
    WHERE id = ${targetId} AND "storeId" = ${storeId}
    FOR UPDATE`;
  const member = rows[0];
  if (!member) throw new AppError("NOT_FOUND", "We couldn't find that person.");
  return member;
}

/** Cancels the member's role change that waits for a password, if any. Lock the member first. */
export async function cancelOpenRoleChange(tx: Tx, userId: string): Promise<number> {
  const { count } = await tx.roleChange.updateMany({
    where: { userId, appliedAt: null, cancelledAt: null },
    data: { cancelledAt: new Date() },
  });
  return count;
}

function assertPending(member: LockedMember): void {
  if (member.status !== "PENDING") {
    throw new AppError("CONFLICT", "This request was already handled.");
  }
}

/**
 * Approve a join request (4.3 step 6): the user becomes ACTIVE and their
 * waiting devices are approved, so their phone shows the PIN screen next.
 */
export async function approveMember(
  actor: MemberActor,
  targetId: string,
): Promise<{ name: string }> {
  return db.$transaction(async (tx) => {
    const member = await lockMember(tx, actor.storeId, targetId);
    assertPending(member);
    const now = new Date();
    await tx.user.update({
      where: { id: member.id },
      data: { status: "ACTIVE", approvedAt: now },
    });
    await tx.device.updateMany({
      where: { userId: member.id, approvedAt: null, revokedAt: null },
      data: { approvedAt: now },
    });
    return { name: member.name };
  });
}

/**
 * Reject a join request: deletes the pending user and their devices, which
 * frees the username and phone. Their phone falls back to "Scan your store's
 * QR code". A pending user owns nothing else (no sessions, pulls or invites).
 */
export async function rejectMember(
  actor: MemberActor,
  targetId: string,
): Promise<{ name: string }> {
  return db.$transaction(async (tx) => {
    const member = await lockMember(tx, actor.storeId, targetId);
    assertPending(member);
    await tx.session.deleteMany({ where: { userId: member.id } });
    await tx.device.deleteMany({ where: { userId: member.id } });
    await tx.user.delete({ where: { id: member.id } });
    return { name: member.name };
  });
}

/**
 * Remove a person (4.9): DISABLED, and in the same transaction every session
 * is deleted and every device revoked, so they're out on their next request.
 * Not allowed on yourself or on another manager.
 */
export async function removeMember(
  actor: MemberActor,
  targetId: string,
): Promise<{ name: string }> {
  if (targetId === actor.userId) {
    throw new AppError("FORBIDDEN", "You can't remove yourself.");
  }
  return db.$transaction(async (tx) => {
    const member = await lockMember(tx, actor.storeId, targetId);
    if (member.role === "MANAGER") {
      throw new AppError("FORBIDDEN", "Change their role first, then remove them.");
    }
    if (member.status !== "ACTIVE") {
      throw new AppError("CONFLICT", "This person isn't an active member.");
    }
    const now = new Date();
    await tx.user.update({
      where: { id: member.id },
      data: { status: "DISABLED", pullTexts: false },
    });
    await cancelOpenRoleChange(tx, member.id);
    await tx.phoneVerification.deleteMany({ where: { userId: member.id } });
    await tx.pinResetRequest.deleteMany({ where: { userId: member.id } });
    await tx.session.deleteMany({ where: { userId: member.id } });
    await tx.device.updateMany({
      where: { userId: member.id, revokedAt: null },
      data: { revokedAt: now },
    });
    return { name: member.name };
  });
}

type MemberDevice = { id: string; label: string | null; revokedAt: Date | null };

// Locks the member, then finds one of their phones. Shared guards for
// signing out a session and revoking a phone.
async function lockMemberDevice(
  tx: Tx,
  actor: MemberActor,
  targetId: string,
  deviceId: string,
): Promise<{ member: LockedMember; device: MemberDevice }> {
  if (deviceId === actor.deviceId) {
    throw new AppError("FORBIDDEN", "Use Log out to sign out of this phone.");
  }
  const member = await lockMember(tx, actor.storeId, targetId);
  if (member.status !== "ACTIVE") {
    throw new AppError("CONFLICT", "This person isn't an active member.");
  }
  const device = await tx.device.findFirst({
    where: { id: deviceId, userId: member.id, storeId: actor.storeId },
    select: { id: true, label: true, revokedAt: true },
  });
  if (!device) throw new AppError("NOT_FOUND", "We couldn't find that phone.");
  return { member, device };
}

/**
 * Sign a member out of one phone. A phone has at most one session (unlock
 * replaces it), so the device id names the session without exposing its id.
 * The phone stays trusted; they unlock with their PIN again.
 */
export async function endMemberSession(
  actor: MemberActor,
  targetId: string,
  deviceId: string,
): Promise<{ name: string; deviceLabel: string | null }> {
  return db.$transaction(async (tx) => {
    const { member, device } = await lockMemberDevice(tx, actor, targetId, deviceId);
    const { count } = await tx.session.deleteMany({
      where: { deviceId: device.id, userId: member.id },
    });
    if (count === 0) {
      throw new AppError("CONFLICT", "They're already signed out on that phone.");
    }
    return { name: member.name, deviceLabel: device.label };
  });
}

/**
 * Revoke a phone (4.10): `revokedAt` is set and its sessions are deleted in
 * the same transaction, so it stops working on its next request.
 */
export async function revokeMemberDevice(
  actor: MemberActor,
  targetId: string,
  deviceId: string,
): Promise<{ name: string; deviceLabel: string | null }> {
  return db.$transaction(async (tx) => {
    const { member, device } = await lockMemberDevice(tx, actor, targetId, deviceId);
    if (device.revokedAt) {
      throw new AppError("CONFLICT", "That phone was already revoked.");
    }
    await tx.device.update({ where: { id: device.id }, data: { revokedAt: new Date() } });
    await tx.session.deleteMany({ where: { deviceId: device.id } });
    // A request from a trusted phone may have come from this one.
    await tx.pinResetRequest.deleteMany({
      where: { userId: member.id, newDeviceTokenHash: null },
    });
    return { name: member.name, deviceLabel: device.label };
  });
}
