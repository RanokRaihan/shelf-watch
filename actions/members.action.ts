"use server";

import { ok } from "@/lib/core/action-result";
import { AppError } from "@/lib/core/errors";
import {
  approveMember,
  endMemberSession,
  rejectMember,
  removeMember,
  revokeMemberDevice,
} from "@/lib/store/members";
import { approvePinReset, rejectPinReset } from "@/lib/store/pin-resets";
import { cancelRoleChange, changeMemberRole } from "@/lib/store/roles";
import { createAction } from "@/lib/core/safe-action";
import { can, type ManagePermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { roleNoun } from "@/lib/format/role";
import {
  changeMemberRoleSchema,
  memberActionSchema,
  memberDeviceActionSchema,
} from "@/lib/validations/members.validation";
import { approvePinResetSchema } from "@/lib/validations/pin-reset.validation";

// `requirePermission()` runs first (`createAction` rethrows its redirect).
// The store comes from the session, never the client.
async function actor(permission: ManagePermission) {
  const { user, device } = await requirePermission(permission);
  return { storeId: user.storeId, userId: user.id, deviceId: device.id };
}

// Your own phones need only the manage area; anyone else's need `devices.manageOthers`.
async function deviceActor(targetId: string) {
  const { user, device } = await requirePermission("manage.open");
  if (targetId !== user.id && !can(user.role, "devices.manageOthers")) {
    throw new AppError("FORBIDDEN", "Only a manager can do that.");
  }
  return { storeId: user.storeId, userId: user.id, deviceId: device.id };
}

export const approveMemberAction = createAction(memberActionSchema, async ({ userId }) => {
  const { name } = await approveMember(await actor("members.approve"), userId);
  return ok({ name }, `${name} can now unlock with their PIN.`);
});

export const rejectMemberAction = createAction(memberActionSchema, async ({ userId }) => {
  const { name } = await rejectMember(await actor("members.approve"), userId);
  return ok({ name }, `${name}'s request was rejected.`);
});

export const removeMemberAction = createAction(memberActionSchema, async ({ userId }) => {
  const { name } = await removeMember(await actor("members.remove"), userId);
  return ok({ name }, `${name} was removed and signed out.`);
});

export const changeMemberRoleAction = createAction(
  changeMemberRoleSchema,
  async ({ userId, role }) => {
    const by = await actor("members.changeRole");
    const { name, applied } = await changeMemberRole(by, userId, role);
    const who = userId === by.userId ? "You're" : `${name} is`;
    return ok(
      { name },
      applied
        ? `${who} now ${roleNoun(role)}.`
        : `${name} will be ${roleNoun(role)} once they add an email and password.`,
    );
  },
);

export const cancelRoleChangeAction = createAction(memberActionSchema, async ({ userId }) => {
  const { name } = await cancelRoleChange(await actor("members.changeRole"), userId);
  return ok({ name }, `${name}'s promotion was cancelled.`);
});

export const endMemberSessionAction = createAction(
  memberDeviceActionSchema,
  async ({ userId, deviceId }) => {
    const { name, deviceLabel } = await endMemberSession(await deviceActor(userId), userId, deviceId);
    return ok({ name }, `${name} was signed out of ${deviceLabel ?? "their phone"}.`);
  },
);

export const revokeMemberDeviceAction = createAction(
  memberDeviceActionSchema,
  async ({ userId, deviceId }) => {
    const { name, deviceLabel } = await revokeMemberDevice(await deviceActor(userId), userId, deviceId);
    return ok({ name }, `${deviceLabel ?? "Phone"} was revoked. ${name} is signed out on it.`);
  },
);

export const approvePinResetAction = createAction(
  approvePinResetSchema,
  async ({ userId, code }) => {
    const { name } = await approvePinReset(await actor("pinResets.handle"), userId, code);
    return ok({ name }, `${name} can now unlock with their new PIN.`);
  },
);

export const rejectPinResetAction = createAction(memberActionSchema, async ({ userId }) => {
  const { name } = await rejectPinReset(await actor("pinResets.handle"), userId);
  return ok({ name }, `${name}'s PIN reset was rejected.`);
});
