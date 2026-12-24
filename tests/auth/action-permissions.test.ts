import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/app/generated/prisma/client";
import { changeEmailAction, sendEmailCodeAction } from "@/actions/email-verification.action";
import { managerLoginAction } from "@/actions/manager-login.action";
import {
  approveMemberAction,
  approvePinResetAction,
  cancelRoleChangeAction,
  changeMemberRoleAction,
  endMemberSessionAction,
  rejectMemberAction,
  rejectPinResetAction,
  removeMemberAction,
  revokeMemberDeviceAction,
} from "@/actions/members.action";
import {
  approveEditRequestAction,
  dismissEditRequestAction,
  requestProductEditAction,
  updateStoreProductAction,
} from "@/actions/product-edit.action";
import {
  changePhoneAction,
  confirmPhoneCodeAction,
  setPullTextTimeAction,
  turnOffMemberPullTextsAction,
  turnOffPullTextsAction,
  turnOnPullTextsAction,
} from "@/actions/pull-texts.action";
import { deletePullItemAction, markPullItemAction, undoPullItemAction } from "@/actions/pulls.action";
import { createProductAction, createPullItemAction, lookUpBarcodeAction } from "@/actions/scan.action";
import { rotateJoinLinkAction } from "@/actions/store-invite.action";
import { changeUnverifiedEmail, sendVerificationCode } from "@/lib/auth/email-verification";
import type { ManagePermission } from "@/lib/auth/permissions";
import { canOpenManage, getSession, requireManagerLogin, requirePermission } from "@/lib/auth/session";
import { approveEditRequest, createEditRequest, dismissEditRequest } from "@/lib/products/edit-requests";
import { lookUpStoreProduct, saveStoreProduct } from "@/lib/products/products";
import { updateStoreProduct } from "@/lib/products/store-products";
import { createPullItem, deletePullItem, markPullItem, undoPullItem } from "@/lib/pulls/pull-items";
import {
  changeOwnPhone,
  confirmPhoneCode,
  turnOffOwnPullTexts,
  turnOnOwnPullTexts,
} from "@/lib/sms/pull-text-opt-in";
import { setPullTextTime, turnOffMemberPullTexts } from "@/lib/sms/pull-texts";
import {
  approveMember,
  endMemberSession,
  rejectMember,
  removeMember,
  revokeMemberDevice,
} from "@/lib/store/members";
import { approvePinReset, rejectPinReset } from "@/lib/store/pin-resets";
import { cancelRoleChange, changeMemberRole } from "@/lib/store/roles";
import { rotateJoinLink } from "@/lib/store/store-invite";

// The real guards and actions run; only the session row, cookies and the work behind an action are fake.
const { findSession, updateSession, Redirect } = vi.hoisted(() => ({
  findSession: vi.fn(),
  updateSession: vi.fn(),
  Redirect: class extends Error {},
}));

vi.mock("@/lib/db", () => ({
  db: { session: { findUnique: findSession, deleteMany: vi.fn(), update: updateSession } },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => ({ value: "session-token" }), set: vi.fn(), delete: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Redirect) throw error;
  },
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

vi.mock("@/lib/store/members", { spy: true });
vi.mock("@/lib/store/pin-resets", { spy: true });
vi.mock("@/lib/store/roles", { spy: true });
vi.mock("@/lib/store/store-invite", { spy: true });
vi.mock("@/lib/products/edit-requests", { spy: true });
vi.mock("@/lib/products/store-products", { spy: true });
vi.mock("@/lib/products/products", { spy: true });
vi.mock("@/lib/pulls/pull-items", { spy: true });
vi.mock("@/lib/auth/email-verification", { spy: true });
vi.mock("@/lib/sms/pull-text-opt-in", { spy: true });
vi.mock("@/lib/sms/pull-texts", { spy: true });

type Overrides = {
  hasPassword?: boolean;
  managerUntil?: Date | null;
  status?: "ACTIVE" | "DISABLED" | "PENDING";
};

const inTenMinutes = () => new Date(Date.now() + 10 * 60_000);

function signIn(role: Role, overrides: Overrides = {}) {
  const { hasPassword = role !== "ASSOCIATE", managerUntil = inTenMinutes(), status = "ACTIVE" } = overrides;
  const now = new Date();
  findSession.mockResolvedValue({
    id: "session",
    expiresAt: inTenMinutes(),
    lastActiveAt: now,
    managerUntil,
    user: {
      id: "me",
      storeId: "my-store",
      name: "Me",
      username: "me",
      role,
      status,
      passwordHash: hasPassword ? "hash" : null,
      store: { id: "my-store", name: "Store", timezone: "America/New_York", defaultLeadDays: 7 },
    },
    device: {
      id: "my-phone", storeId: "my-store", approvedAt: now, revokedAt: null, lastSeenAt: now, createdAt: now,
    },
  });
}

// Where the call sent the user, or "ok" / the error code.
async function outcome(call: () => Promise<unknown>): Promise<string> {
  try {
    const result = (await call()) as { ok?: boolean; error?: { code: string } } | undefined;
    return result?.ok === false ? result.error!.code : "ok";
  } catch (error) {
    if (error instanceof Redirect) return error.message;
    throw error;
  }
}

const GTIN = "00012345678905";
const them = { userId: "them" };
const theirPhone = { userId: "them", deviceId: "their-phone" };
const edit = { gtin: GTIN, name: "Milk", itemNumber: "", aisle: "", section: "", shelf: "", leadDays: "" };
const pull = { gtin: GTIN, expiryDate: "", pullDate: "2030-01-01", aisle: "", section: "", shelf: "" };
const barcode = { barcode: "012345678905", format: "UPC_A" as const };

type Case = { name: string; run: () => Promise<unknown>; work: (...args: never[]) => unknown };

const everyone: Case[] = [
  { name: "look up a barcode", run: () => lookUpBarcodeAction(barcode), work: lookUpStoreProduct },
  { name: "save a scanned product", run: () => createProductAction({ ...barcode, name: "Milk", brand: "", size: "" }), work: saveStoreProduct },
  { name: "add a pull", run: () => createPullItemAction(pull), work: createPullItem },
  { name: "mark a pull", run: () => markPullItemAction({ id: "p", status: "SKIPPED" }), work: markPullItem },
  { name: "delete a pull", run: () => deletePullItemAction({ id: "p" }), work: deletePullItem },
  { name: "undo a pull", run: () => undoPullItemAction({ id: "p" }), work: undoPullItem },
  { name: "suggest a product edit", run: () => requestProductEditAction({ gtin: GTIN, proposedName: "Milk", note: "" }), work: createEditRequest },
];

const manageTeam: Case[] = [
  { name: "approve a member", run: () => approveMemberAction(them), work: approveMember },
  { name: "reject a member", run: () => rejectMemberAction(them), work: rejectMember },
  { name: "approve a PIN reset", run: () => approvePinResetAction({ ...them, code: "1234" }), work: approvePinReset },
  { name: "reject a PIN reset", run: () => rejectPinResetAction(them), work: rejectPinReset },
  { name: "edit a product", run: () => updateStoreProductAction(edit), work: updateStoreProduct },
  { name: "approve an edit request", run: () => approveEditRequestAction({ requestId: "r" }), work: approveEditRequest },
  { name: "dismiss an edit request", run: () => dismissEditRequestAction({ requestId: "r" }), work: dismissEditRequest },
  { name: "change own email", run: () => changeEmailAction({ email: "me@example.com" }), work: changeUnverifiedEmail },
  { name: "turn on own texts", run: () => turnOnPullTextsAction(), work: turnOnOwnPullTexts },
  { name: "confirm own phone code", run: () => confirmPhoneCodeAction({ code: "123456" }), work: confirmPhoneCode },
  { name: "turn off own texts", run: () => turnOffPullTextsAction(), work: turnOffOwnPullTexts },
  { name: "change own number", run: () => changePhoneAction({ phone: "2155550123" }), work: changeOwnPhone },
];

const managerOnly: (Case & { moderator: string })[] = [
  { name: "remove a member", run: () => removeMemberAction(them), work: removeMember, moderator: "/manage" },
  { name: "change a role", run: () => changeMemberRoleAction({ ...them, role: "MANAGER" }), work: changeMemberRole, moderator: "/manage" },
  { name: "cancel a promotion", run: () => cancelRoleChangeAction(them), work: cancelRoleChange, moderator: "/manage" },
  { name: "rotate the join link", run: () => rotateJoinLinkAction(), work: rotateJoinLink, moderator: "/manage" },
  { name: "set the text time", run: () => setPullTextTimeAction({ minute: 450 }), work: setPullTextTime, moderator: "/manage" },
  { name: "turn off someone's texts", run: () => turnOffMemberPullTextsAction(them), work: turnOffMemberPullTexts, moderator: "/manage" },
  { name: "sign another member out", run: () => endMemberSessionAction(theirPhone), work: endMemberSession, moderator: "FORBIDDEN" },
  { name: "revoke another member's phone", run: () => revokeMemberDeviceAction(theirPhone), work: revokeMemberDevice, moderator: "FORBIDDEN" },
];

const ROLES: Role[] = ["MANAGER", "MODERATOR", "ASSOCIATE"];

beforeEach(() => {
  vi.clearAllMocks();
  for (const { work } of [...everyone, ...manageTeam, ...managerOnly]) {
    vi.mocked(work as () => unknown).mockResolvedValue({ name: "Ann", kind: "lookup-failed" });
  }
  vi.mocked(sendVerificationCode).mockResolvedValue(undefined);
});

describe.each(everyone)("everyone may $name", ({ run, work }) => {
  it.each(ROLES)("%s, with only a PIN", async (role) => {
    signIn(role, { managerUntil: null });
    expect(await outcome(run)).toBe("ok");
    expect(work).toHaveBeenCalledOnce();
    expect(vi.mocked(work).mock.calls[0][0]).toMatchObject({ storeId: "my-store" });
  });

  it("not when removed or signed out", async () => {
    signIn("ASSOCIATE", { status: "DISABLED" });
    expect(await outcome(run)).toBe("/unlock");
    findSession.mockResolvedValue(null);
    expect(await outcome(run)).toBe("/unlock");
    expect(work).not.toHaveBeenCalled();
  });
});

describe.each(manageTeam)("managers and moderators may $name", ({ run, work }) => {
  it.each(["MANAGER", "MODERATOR"] as const)("%s", async (role) => {
    signIn(role);
    expect(await outcome(run)).toBe("ok");
    expect(work).toHaveBeenCalledOnce();
  });

  it("not an associate, even with a password and leftover access", async () => {
    signIn("ASSOCIATE", { hasPassword: true });
    expect(await outcome(run)).toBe("/pulls");
    expect(work).not.toHaveBeenCalled();
  });

  it.each(["MANAGER", "MODERATOR"] as const)("%s needs the password again without access", async (role) => {
    signIn(role, { managerUntil: null });
    expect(await outcome(run)).toMatch(/^\/manage\/login/);
    signIn(role, { managerUntil: new Date(Date.now() - 1) });
    expect(await outcome(run)).toMatch(/^\/manage\/login/);
    expect(work).not.toHaveBeenCalled();
  });
});

describe.each(managerOnly)("only a manager may $name", ({ run, work, moderator }) => {
  it("MANAGER", async () => {
    signIn("MANAGER");
    expect(await outcome(run)).toBe("ok");
    expect(work).toHaveBeenCalledOnce();
  });

  it.each([["MODERATOR", moderator], ["ASSOCIATE", "/pulls"]] as const)("not %s", async (role, expected) => {
    signIn(role, { hasPassword: true });
    expect(await outcome(run)).toBe(expected);
    expect(work).not.toHaveBeenCalled();
  });
});

describe("own texts", () => {
  it("always act on the signed-in person", async () => {
    signIn("MODERATOR");
    const forged = turnOnPullTextsAction as unknown as (input: object) => Promise<unknown>;
    expect(await outcome(() => forged({ userId: "them" }))).toBe("ok");
    expect(turnOnOwnPullTexts).toHaveBeenCalledExactlyOnceWith("me");
  });
});

describe("own phones", () => {
  const ownOther = { userId: "me", deviceId: "my-other-phone" };

  it.each(["MANAGER", "MODERATOR"] as const)("%s may sign out and revoke their own", async (role) => {
    signIn(role);
    expect(await outcome(() => endMemberSessionAction(ownOther))).toBe("ok");
    expect(await outcome(() => revokeMemberDeviceAction(ownOther))).toBe("ok");
  });
});

describe("page guard", () => {
  const visit = (permission: ManagePermission, next?: string) =>
    outcome(() => requirePermission(permission, { next }));

  it.each([
    ["manage.open", "ok", "ok"],
    ["members.view", "ok", "ok"],
    ["products.edit", "ok", "ok"],
    ["joinLink.manage", "ok", "/manage"],
  ] as const)("%s", async (permission, manager, moderator) => {
    signIn("MANAGER");
    expect(await visit(permission)).toBe(manager);
    signIn("MODERATOR");
    expect(await visit(permission)).toBe(moderator);
    signIn("ASSOCIATE");
    expect(await visit(permission)).toBe("/pulls");
  });

  it("comes back to the page after the password", async () => {
    signIn("MODERATOR", { managerUntil: null });
    expect(await visit("products.edit", "/manage/products")).toBe("/manage/login?next=%2Fmanage%2Fproducts");
    expect(await outcome(() => requireManagerLogin())).toBe("ok");
  });

  it("keeps a moderator without a password out, login page included", async () => {
    signIn("MODERATOR", { hasPassword: false });
    expect(await visit("manage.open")).toBe("/pulls");
    expect(await outcome(() => requireManagerLogin())).toBe("/pulls");
    expect(await outcome(() => sendEmailCodeAction())).toBe("/pulls");
    expect(await outcome(() => managerLoginAction({ password: "anything", next: "/manage" }))).toBe("FORBIDDEN");
    expect(updateSession).not.toHaveBeenCalled();
  });

  it("uses the role in the database on each request", async () => {
    signIn("MANAGER");
    expect(await visit("joinLink.manage")).toBe("ok");
    signIn("MODERATOR");
    expect(await visit("joinLink.manage")).toBe("/manage");
    signIn("ASSOCIATE", { hasPassword: true });
    expect(await visit("manage.open")).toBe("/pulls");
  });

  it("never returns the password hash", async () => {
    signIn("MANAGER");
    const auth = (await getSession())!;
    expect(canOpenManage(auth)).toBe(true);
    expect(auth.user).not.toHaveProperty("passwordHash");
  });
});
