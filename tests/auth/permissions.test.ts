import { describe, expect, it } from "vitest";

import { can, type Permission } from "@/lib/auth/permissions";
import { memberActionKind } from "@/lib/store/members";

const YES = true;
const NO = false;

// The table in docs/auth-flow.md 1.1: manager, moderator, associate.
const TABLE: Record<Permission, [boolean, boolean, boolean]> = {
  "pulls.handle": [YES, YES, YES],
  "pulls.view": [YES, YES, YES],
  "products.suggest": [YES, YES, YES],
  "account.own": [YES, YES, YES],
  "manage.open": [YES, YES, NO],
  "members.view": [YES, YES, NO],
  "members.approve": [YES, YES, NO],
  "pinResets.handle": [YES, YES, NO],
  "products.edit": [YES, YES, NO],
  "members.changeRole": [YES, NO, NO],
  "members.remove": [YES, NO, NO],
  "devices.manageOthers": [YES, NO, NO],
  "joinLink.manage": [YES, NO, NO],
  "store.settings": [YES, NO, NO],
};

describe("permission table", () => {
  it.each(Object.entries(TABLE))("%s", (permission, [manager, moderator, associate]) => {
    expect(can("MANAGER", permission as Permission)).toBe(manager);
    expect(can("MODERATOR", permission as Permission)).toBe(moderator);
    expect(can("ASSOCIATE", permission as Permission)).toBe(associate);
  });
});

describe("member actions menu", () => {
  const member = (status: "PENDING" | "ACTIVE" | "DISABLED", role: "MANAGER" | "MODERATOR" | "ASSOCIATE" = "ASSOCIATE") =>
    ({ id: "them", role, status }) as const;

  it.each([
    ["MANAGER", "pending", "active"],
    ["MODERATOR", "pending", null],
    ["ASSOCIATE", null, null],
  ] as const)("%s", (role, pending, active) => {
    const actor = { id: "me", role };
    expect(memberActionKind(actor, member("PENDING"))).toBe(pending);
    expect(memberActionKind(actor, member("ACTIVE"))).toBe(active);
    expect(memberActionKind(actor, member("ACTIVE", "MODERATOR"))).toBe(active);
    expect(memberActionKind(actor, member("ACTIVE", "MANAGER"))).toBeNull();
    expect(memberActionKind(actor, member("DISABLED"))).toBeNull();
    expect(memberActionKind({ id: "them", role }, member("ACTIVE"))).toBeNull();
  });
});
