import { describe, expect, it } from "vitest";

import { can, type Permission } from "@/lib/auth/permissions";
import { memberActions } from "@/lib/store/members";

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
  "pullTexts.receive": [YES, YES, NO],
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

  const nothing = { canApprove: false, roles: [], canRemove: false };
  const them = { id: "them" };

  it("manager", () => {
    const actor = { id: "me", role: "MANAGER" } as const;
    expect(memberActions(actor, member("PENDING"))).toEqual({ ...nothing, canApprove: true });
    expect(memberActions(actor, member("ACTIVE"))).toEqual({
      canApprove: false, roles: ["MANAGER", "MODERATOR"], canRemove: true,
    });
    expect(memberActions(actor, member("ACTIVE", "MODERATOR"))).toEqual({
      canApprove: false, roles: ["MANAGER", "ASSOCIATE"], canRemove: true,
    });
    // Managers are demoted first, then removed.
    expect(memberActions(actor, member("ACTIVE", "MANAGER"))).toEqual({
      canApprove: false, roles: ["MODERATOR", "ASSOCIATE"], canRemove: false,
    });
    expect(memberActions(actor, member("DISABLED"))).toEqual(nothing);
  });

  it("may only step down on yourself", () => {
    expect(memberActions({ ...them, role: "MANAGER" }, member("ACTIVE", "MANAGER"))).toEqual({
      ...nothing, roles: ["MODERATOR", "ASSOCIATE"],
    });
    expect(memberActions({ ...them, role: "MODERATOR" }, member("ACTIVE", "MODERATOR"))).toEqual(nothing);
  });

  it("moderator and associate", () => {
    const moderator = { id: "me", role: "MODERATOR" } as const;
    expect(memberActions(moderator, member("PENDING"))).toEqual({ ...nothing, canApprove: true });
    expect(memberActions(moderator, member("ACTIVE"))).toEqual(nothing);
    const associate = { id: "me", role: "ASSOCIATE" } as const;
    expect(memberActions(associate, member("PENDING"))).toEqual(nothing);
    expect(memberActions(associate, member("ACTIVE"))).toEqual(nothing);
  });
});
