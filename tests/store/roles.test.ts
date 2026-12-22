import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/app/generated/prisma/client";
import { finishRoleSetup } from "@/lib/auth/role-setup";
import { requireSession, type AuthContext } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { removeMember } from "@/lib/store/members";
import { cancelRoleChange, changeMemberRole, getOpenRoleChange, listRoleChanges } from "@/lib/store/roles";
import { roleSetupSchema } from "@/lib/validations/role-setup.validation";

vi.mock("@/lib/auth/session", () => ({ requireSession: vi.fn() }));
vi.mock("@/lib/auth/email-verification", () => ({ sendVerificationCode: vi.fn().mockResolvedValue(undefined) }));

const setup = { email: "roles-test@example.com", password: "new-password", confirmPassword: "new-password" };

describe("role setup input", () => {
  it("needs a valid email and a matching password", () => {
    expect(roleSetupSchema.parse({ ...setup, email: " Roles-Test@Example.com " })).toEqual(setup);
    const wrong = roleSetupSchema.safeParse({ ...setup, email: "", confirmPassword: "other" });
    expect(wrong.error?.issues.map((issue) => issue.path[0])).toEqual(["email", "confirmPassword"]);
  });
});

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("changing roles (database)", () => {
  const STORES = ["Roles test store", "Roles test other store"];
  let storeId: string;
  let otherStoreId: string;
  let next = 0;

  async function clean() {
    const inStore = { store: { name: { in: STORES } } };
    await db.roleChange.deleteMany({ where: inStore });
    await db.session.deleteMany({ where: { user: inStore } });
    await db.device.deleteMany({ where: inStore });
    await db.user.deleteMany({ where: inStore });
    await db.store.deleteMany({ where: { name: { in: STORES } } });
  }

  async function person(role: Role, hasPassword = role !== "ASSOCIATE", inStoreId = storeId) {
    next += 1;
    return db.user.create({
      data: {
        storeId: inStoreId,
        name: `Person ${next}`,
        username: `roles_test_${next}`,
        phone: `+1215555${String(2000 + next)}`,
        pinHash: "x",
        passwordHash: hasPassword ? "hash" : null,
        status: "ACTIVE",
        role,
      },
    });
  }

  async function session(userId: string) {
    const id = `roles-test-session-${userId}`;
    const device = await db.device.create({ data: { storeId, userId, tokenHash: id, approvedAt: new Date() } });
    const soon = new Date(Date.now() + 600_000);
    await db.session.create({ data: { id, userId, deviceId: device.id, expiresAt: soon, managerUntil: soon } });
    vi.mocked(requireSession).mockResolvedValue({ user: { id: userId, storeId }, session: { id } } as AuthContext);
    return id;
  }

  const as = (user: { id: string }) => ({ storeId, userId: user.id, deviceId: "none" });
  const roleOf = async (user: { id: string }) =>
    (await db.user.findUniqueOrThrow({ where: { id: user.id } })).role;

  beforeEach(async () => {
    await clean();
    storeId = (await db.store.create({ data: { name: STORES[0] } })).id;
    otherStoreId = (await db.store.create({ data: { name: STORES[1] } })).id;
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  it("changes a role right away for someone with a password, and logs it", async () => {
    const [sam, ann] = [await person("MANAGER"), await person("MODERATOR")];
    expect(await changeMemberRole(as(sam), ann.id, "MANAGER")).toEqual({ name: ann.name, applied: true });
    expect(await roleOf(ann)).toBe("MANAGER");
    await changeMemberRole(as(ann), sam.id, "ASSOCIATE");
    expect(await roleOf(sam)).toBe("ASSOCIATE");
    expect(await listRoleChanges(storeId, sam.id)).toMatchObject([
      { fromRole: "MANAGER", toRole: "ASSOCIATE", appliedAt: expect.any(Date), changedBy: { name: ann.name } },
    ]);
  });

  it("ends manager access when someone becomes an associate, and keeps them signed in", async () => {
    const [sam, ann] = [await person("MANAGER"), await person("MANAGER")];
    const id = await session(ann.id);
    await changeMemberRole(as(sam), ann.id, "ASSOCIATE");
    expect((await db.session.findUniqueOrThrow({ where: { id } })).managerUntil).toBeNull();
  });

  it("keeps the last manager, not counting ones who can't act", async () => {
    const sam = await person("MANAGER");
    await person("MANAGER", false);
    await person("MANAGER", true, otherStoreId);
    await expect(changeMemberRole(as(sam), sam.id, "MODERATOR")).rejects.toMatchObject({ code: "CONFLICT" });
    const ann = await person("MANAGER");
    await changeMemberRole(as(sam), sam.id, "MODERATOR");
    expect(await roleOf(sam)).toBe("MODERATOR");
    await expect(changeMemberRole(as(ann), ann.id, "ASSOCIATE")).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("leaves one manager when two demote each other, or both step down, at once", async () => {
    for (const targetsOther of [true, false]) {
      await db.roleChange.deleteMany({ where: { storeId } });
      await db.user.deleteMany({ where: { storeId } });
      const [sam, ann] = [await person("MANAGER"), await person("MANAGER")];
      const results = await Promise.allSettled([
        changeMemberRole(as(sam), targetsOther ? ann.id : sam.id, "ASSOCIATE"),
        changeMemberRole(as(ann), targetsOther ? sam.id : ann.id, "ASSOCIATE"),
      ]);
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(await db.user.count({ where: { storeId, role: "MANAGER" } })).toBe(1);
    }
  });

  it("refuses another store's people, the same role, inactive people and former managers", async () => {
    const [sam, ann] = [await person("MANAGER"), await person("ASSOCIATE")];
    const stranger = await person("ASSOCIATE", false, otherStoreId);
    await expect(changeMemberRole(as(sam), stranger.id, "MANAGER")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(changeMemberRole(as(sam), ann.id, "ASSOCIATE")).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(changeMemberRole(as(ann), sam.id, "ASSOCIATE")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.user.update({ where: { id: ann.id }, data: { status: "DISABLED" } });
    await expect(changeMemberRole(as(sam), ann.id, "MANAGER")).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("waits for a password, then starts the role and drops an open PIN reset", async () => {
    const [sam, ann] = [await person("MANAGER"), await person("ASSOCIATE")];
    expect(await changeMemberRole(as(sam), ann.id, "MODERATOR")).toMatchObject({ applied: false });
    // A second choice replaces the first.
    await changeMemberRole(as(sam), ann.id, "MANAGER");
    expect(await roleOf(ann)).toBe("ASSOCIATE");
    expect(await getOpenRoleChange(ann.id)).toMatchObject({ toRole: "MANAGER" });

    await db.pinResetRequest.create({
      data: { userId: ann.id, pinHash: "y", code: "1234", expiresAt: new Date(Date.now() + 600_000) },
    });
    const id = await session(ann.id);
    await db.session.update({ where: { id }, data: { managerUntil: null } });
    expect(await finishRoleSetup(setup)).toEqual({ role: "MANAGER" });

    const saved = await db.user.findUniqueOrThrow({ where: { id: ann.id } });
    expect(saved).toMatchObject({ role: "MANAGER", email: setup.email, emailVerifiedAt: null });
    expect(saved.passwordHash).not.toBeNull();
    expect((await db.session.findUniqueOrThrow({ where: { id } })).managerUntil).not.toBeNull();
    expect(await db.pinResetRequest.count({ where: { userId: ann.id } })).toBe(0);
    expect(await getOpenRoleChange(ann.id)).toBeNull();
    await expect(finishRoleSetup(setup)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("can't be finished after a cancel, a removal, or with an existing password", async () => {
    const sam = await person("MANAGER");
    const refused = async (change: (id: string) => Promise<unknown>) => {
      const ann = await person("ASSOCIATE");
      await changeMemberRole(as(sam), ann.id, "MANAGER");
      await session(ann.id);
      await change(ann.id);
      await expect(finishRoleSetup(setup)).rejects.toMatchObject({ code: "CONFLICT" });
      expect(await roleOf(ann)).toBe("ASSOCIATE");
      return ann;
    };
    const cancelled = await refused((id) => cancelRoleChange(as(sam), id));
    await expect(cancelRoleChange(as(sam), cancelled.id)).rejects.toMatchObject({ code: "CONFLICT" });
    const removed = await refused((id) => removeMember(as(sam), id));
    expect(await getOpenRoleChange(removed.id)).toBeNull();
    await refused((id) => db.user.update({ where: { id }, data: { passwordHash: "hash" } }));
  });
});
