import type { Role } from "@/app/generated/prisma/client";

// Who may do what (docs/auth-flow.md 1.1). Pure, so it works on the client and the server.
const EVERYONE = ["MANAGER", "MODERATOR", "ASSOCIATE"] as const;
const MANAGE_TEAM = ["MANAGER", "MODERATOR"] as const;
const MANAGER = ["MANAGER"] as const;

// Need only a session.
const everydayPermissions = {
  "pulls.handle": EVERYONE,
  "pulls.view": EVERYONE,
  "products.suggest": EVERYONE,
  "account.own": EVERYONE,
} satisfies Record<string, readonly Role[]>;

// Need a recent password too: check these with `requirePermission()`.
const managePermissions = {
  "manage.open": MANAGE_TEAM,
  "members.view": MANAGE_TEAM,
  "members.approve": MANAGE_TEAM,
  "pinResets.handle": MANAGE_TEAM,
  "products.edit": MANAGE_TEAM,
  // Get the daily pull text, and turn your own on or off.
  "pullTexts.receive": MANAGE_TEAM,
  "members.changeRole": MANAGER,
  "members.remove": MANAGER,
  "devices.manageOthers": MANAGER,
  "joinLink.manage": MANAGER,
  "store.settings": MANAGER,
} satisfies Record<string, readonly Role[]>;

const permissions: Record<Permission, readonly Role[]> = {
  ...everydayPermissions,
  ...managePermissions,
};

export type ManagePermission = keyof typeof managePermissions;
export type Permission =
  | keyof typeof everydayPermissions
  | ManagePermission;

export function can(role: Role, permission: Permission): boolean {
  return permissions[permission].includes(role);
}
