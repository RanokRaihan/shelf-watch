import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { DEVICE_COOKIE, SESSION_COOKIE } from "@/lib/auth/auth-config";
import { joinStore, rejoinStore } from "@/lib/auth/join";
import { hashSecret } from "@/lib/auth/passwords";
import {
  cancelPinReset,
  requestPinReset,
  requestPinResetOnNewPhone,
  resetPinWithPassword,
} from "@/lib/auth/pin-reset";
import { getDevice, getSession } from "@/lib/auth/session";
import { signInWithPassword } from "@/lib/auth/sign-in";
import { hashToken } from "@/lib/auth/tokens";
import { unlockWithPin } from "@/lib/auth/unlock";
import { db } from "@/lib/db";
import {
  getMember,
  listMemberPhones,
  removeMember,
  revokeMemberDevice,
  type MemberActor,
} from "@/lib/store/members";
import {
  approvePinReset,
  countPinResets,
  listPinResets,
  rejectPinReset,
} from "@/lib/store/pin-resets";
import {
  approvePinResetSchema,
  newPhonePinResetSchema,
  newPinFormSchema,
  passwordPinResetSchema,
  pinResetRequestSchema,
} from "@/lib/validations/pin-reset.validation";

const { jar, background } = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  background: [] as Promise<unknown>[],
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.50" }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({
  after: (task: () => Promise<unknown>) => void background.push(task()),
  connection: async () => {},
}));

const flush = () => Promise.all(background.splice(0));

describe("PIN reset input", () => {
  const pins = { pin: "1234", confirmPin: "1234" };

  it("accepts matching PINs and lowercases the username", () => {
    expect(pinResetRequestSchema.safeParse(pins).success).toBe(true);
    expect(passwordPinResetSchema.safeParse({ ...pins, password: "x" }).success).toBe(true);
    expect(newPhonePinResetSchema.parse({ ...pins, token: "t", username: " Ann_1 " }).username).toBe("ann_1");
  });

  it.each([{ confirmPin: "4321" }, { pin: "12", confirmPin: "12" }, { confirmPin: "" }])(
    "rejects %j",
    (change) => {
      expect(pinResetRequestSchema.safeParse({ ...pins, ...change }).success).toBe(false);
    },
  );

  it("shows a PIN mismatch together with other errors", () => {
    const result = newPhonePinResetSchema.safeParse({ pin: "1234", confirmPin: "4321", token: "t", username: "" });
    expect(result.error?.issues.map((issue) => issue.path[0]).sort()).toEqual(["confirmPin", "username"]);
  });

  it("checks only the field the form shows", () => {
    const values = { ...pins, username: "", password: "" };
    expect(newPinFormSchema().safeParse(values).success).toBe(true);
    expect(newPinFormSchema("username").safeParse(values).success).toBe(false);
    expect(newPinFormSchema("password").safeParse(values).success).toBe(false);
  });

  it.each(["123", "12345", "abcd"])("rejects code %s", (code) => {
    expect(approvePinResetSchema.safeParse({ userId: "u", code }).success).toBe(false);
  });
});

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("PIN reset (database)", () => {
  const STORES = ["PIN reset test store", "PIN reset other store"];
  const OLD_PIN = "1111";
  const NEW_PIN = "2222";
  const PASSWORD = "manager-password";
  const INVITE = "pin-reset-test-invite";
  let storeId: string;
  let annId: string;
  let managerId: string;
  let annDeviceId: string;
  let actor: MemberActor;
  let outsider: MemberActor;
  let hashes: { pin: string; password: string };

  const setPhone = (device?: string) => {
    jar.clear();
    if (device) jar.set(DEVICE_COOKIE, device);
  };
  const ann = () => db.user.findUniqueOrThrow({ where: { id: annId } });
  const request = () => db.pinResetRequest.findUnique({ where: { userId: annId } });
  const code = async () => (await request())!.code;
  const unlock = (pin: string) => unlockWithPin({ pin });
  const askOnNewPhone = async (username = "pin_ann") => {
    setPhone();
    const result = await requestPinResetOnNewPhone({
      token: INVITE, username, pin: NEW_PIN, confirmPin: NEW_PIN,
    });
    await flush();
    return result;
  };

  async function clean() {
    const inStore = { store: { name: { in: STORES } } };
    await db.rateLimit.deleteMany({
      where: {
        OR: ["pin-reset", "sign-in", "rejoin", "join"].map((prefix) => ({
          key: { startsWith: prefix },
        })),
      },
    });
    await db.session.deleteMany({ where: { user: inStore } });
    await db.device.deleteMany({ where: inStore });
    await db.storeInvite.deleteMany({ where: inStore });
    await db.user.deleteMany({ where: inStore });
    await db.store.deleteMany({ where: { name: { in: STORES } } });
  }

  beforeEach(async () => {
    await clean();
    setPhone();
    hashes ??= { pin: await hashSecret(OLD_PIN), password: await hashSecret(PASSWORD) };
    const person = { pinHash: hashes.pin, status: "ACTIVE" as const };
    storeId = (await db.store.create({ data: { name: STORES[0] } })).id;
    const otherStoreId = (await db.store.create({ data: { name: STORES[1] } })).id;
    const manager = await db.user.create({
      data: {
        ...person, storeId, name: "Mia", username: "pin_manager", phone: "+12155550181",
        role: "MANAGER", passwordHash: hashes.password,
      },
    });
    managerId = manager.id;
    annId = (
      await db.user.create({
        data: { ...person, storeId, name: "Ann", username: "pin_ann", phone: "+12155550182" },
      })
    ).id;
    await db.storeInvite.create({ data: { storeId, createdById: managerId, token: INVITE } });
    const approvedAt = new Date();
    annDeviceId = (
      await db.device.create({
        data: { storeId, userId: annId, tokenHash: hashToken("ann-phone"), approvedAt },
      })
    ).id;
    await db.device.create({
      data: { storeId, userId: managerId, tokenHash: hashToken("mia-phone"), approvedAt },
    });
    actor = { storeId, userId: managerId, deviceId: "manager-device" };
    outsider = { storeId: otherStoreId, userId: "someone", deviceId: "other-device" };
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  it("trusted phone: the old PIN works until approval, then only the new one", async () => {
    setPhone("ann-phone");
    await requestPinReset(NEW_PIN);
    expect(await getDevice()).toMatchObject({ state: "trusted", pinResetCode: await code() });
    await expect(unlock(NEW_PIN)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });

    const [listed] = await listPinResets(storeId);
    expect(listed).toMatchObject({ userId: annId, isNewPhone: false });
    expect(listed).not.toHaveProperty("code");
    expect(await countPinResets(storeId)).toBe(1);

    await db.user.update({
      where: { id: annId },
      data: { failedPinAttempts: 5, lockedUntil: new Date(Date.now() + 60_000) },
    });
    await db.session.create({
      data: { id: "pin-reset-test", userId: annId, deviceId: annDeviceId, expiresAt: new Date(Date.now() + 60_000) },
    });
    await approvePinReset(actor, annId, await code());

    expect(await ann()).toMatchObject({ failedPinAttempts: 0, lockedUntil: null });
    expect(await db.session.count({ where: { userId: annId } })).toBe(0);
    expect(await request()).toBeNull();
    await expect(unlock(OLD_PIN)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await unlock(NEW_PIN);
    expect((await getSession())?.user.id).toBe(annId);
  });

  it("new phone: approval trusts it and revokes the old one", async () => {
    const { code: shown } = await askOnNewPhone();
    expect(await code()).toBe(shown);
    expect(await getDevice()).toEqual({ state: "none" });
    expect((await listPinResets(storeId))[0].isNewPhone).toBe(true);

    await approvePinReset(actor, annId, shown);
    expect((await getDevice()).state).toBe("trusted");
    await unlock(NEW_PIN);
    expect((await getSession())?.user.id).toBe(annId);
    const old = await db.device.findUniqueOrThrow({ where: { id: annDeviceId } });
    expect(old.revokedAt).not.toBeNull();
  });

  it.each(["nobody_here", "pin_manager"])("new phone: %s gets the same answer, but nothing is saved", async (name) => {
    const { code: shown } = await askOnNewPhone(name);
    expect(shown).toMatch(/^\d{4}$/);
    expect(jar.has(DEVICE_COOKIE)).toBe(true);
    expect(await getDevice()).toEqual({ state: "none" });
    expect(await db.pinResetRequest.count({ where: { user: { storeId } } })).toBe(0);
  });

  it("new phone: can't replace a trusted phone's request, but can replace another new phone's", async () => {
    const first = await askOnNewPhone();
    const firstHash = (await request())!.newDeviceTokenHash;
    await askOnNewPhone();
    expect((await request())!.newDeviceTokenHash).not.toBe(firstHash);
    expect(first.code).toHaveLength(4);

    setPhone("ann-phone");
    await requestPinReset(NEW_PIN);
    const trustedCode = await code();
    await askOnNewPhone();
    expect(await request()).toMatchObject({ code: trustedCode, newDeviceTokenHash: null });
  });

  it("new phone: refuses a rotated link and a phone that's already set up", async () => {
    await db.storeInvite.updateMany({ where: { storeId }, data: { revokedAt: new Date() } });
    await expect(askOnNewPhone()).rejects.toMatchObject({ code: "NOT_FOUND" });
    setPhone("ann-phone");
    const values = { token: INVITE, username: "pin_ann", pin: NEW_PIN, confirmPin: NEW_PIN };
    await expect(requestPinResetOnNewPhone(values)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses a wrong code, an expired request and another store's manager", async () => {
    setPhone("ann-phone");
    await requestPinReset(NEW_PIN);
    const right = await code();
    const wrong = right === "0000" ? "0001" : "0000";
    await expect(approvePinReset(actor, annId, wrong)).rejects.toMatchObject({
      fieldErrors: { code: [expect.any(String)] },
    });
    await expect(approvePinReset(outsider, annId, right)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(rejectPinReset(outsider, annId)).rejects.toMatchObject({ code: "NOT_FOUND" });

    await db.pinResetRequest.update({ where: { userId: annId }, data: { expiresAt: new Date(Date.now() - 1) } });
    await expect(approvePinReset(actor, annId, right)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await countPinResets(storeId)).toBe(0);
    expect(await getDevice()).toMatchObject({ pinResetCode: null });
    expect((await ann()).pinHash).toBe(hashes.pin);
  });

  it("hides members and phones from another store", async () => {
    await expect(removeMember(outsider, annId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(revokeMemberDevice(outsider, annId, annDeviceId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await getMember(outsider.storeId, annId)).toBeNull();
    expect(await listMemberPhones(outsider.storeId, annId)).toEqual([]);
    expect(await listMemberPhones(storeId, annId)).toHaveLength(1);
  });

  it("lets only one of two parallel approvals through", async () => {
    const { code: shown } = await askOnNewPhone();
    const results = await Promise.allSettled([
      approvePinReset(actor, annId, shown),
      approvePinReset(actor, annId, shown),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  });

  it("drops the request on cancel, reject and a correct PIN", async () => {
    setPhone("ann-phone");
    await requestPinReset(NEW_PIN);
    await cancelPinReset();
    expect(await request()).toBeNull();

    await requestPinReset(NEW_PIN);
    await rejectPinReset(actor, annId);
    expect(await request()).toBeNull();

    await requestPinReset(NEW_PIN);
    await unlock(OLD_PIN);
    expect(await request()).toBeNull();

    await askOnNewPhone();
    await rejoinStore({ token: INVITE, username: "pin_ann", pin: OLD_PIN });
    expect(await request()).toBeNull();
  });

  it("drops the request when the person is removed or their phone is revoked", async () => {
    setPhone("ann-phone");
    await requestPinReset(NEW_PIN);
    await revokeMemberDevice(actor, annId, annDeviceId);
    expect(await request()).toBeNull();
    await expect(requestPinReset(NEW_PIN)).rejects.toMatchObject({ code: "FORBIDDEN" });

    await askOnNewPhone();
    await removeMember(actor, annId);
    expect(await request()).toBeNull();
  });

  it("refuses a manager, a phone waiting for approval and a phone with no device", async () => {
    setPhone("mia-phone");
    await expect(requestPinReset(NEW_PIN)).rejects.toMatchObject({ code: "FORBIDDEN" });
    setPhone();
    await expect(requestPinReset(NEW_PIN)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await joinStore({
      token: INVITE, name: "New", username: "pin_new", phone: "+12155550183", pin: OLD_PIN, confirmPin: OLD_PIN,
      acceptTerms: true, acceptPrivacy: true,
    });
    expect(await db.user.findUniqueOrThrow({ where: { username: "pin_new" } })).toMatchObject({
      role: "ASSOCIATE", status: "PENDING",
    });
    await expect(requestPinReset(NEW_PIN)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("limits requests from a trusted phone", async () => {
    setPhone("ann-phone");
    for (let i = 0; i < 5; i++) await requestPinReset(NEW_PIN);
    await expect(requestPinReset(NEW_PIN)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("password: sets a new PIN and signs in without manager access", async () => {
    setPhone("mia-phone");
    await resetPinWithPassword(PASSWORD, NEW_PIN);
    expect((await getSession())?.session.managerUntil).toBeNull();
    jar.delete(SESSION_COOKIE);
    await unlock(NEW_PIN);
    expect((await getSession())?.user.id).toBe(managerId);
  });

  it("password: shares the wrong-password count with /sign-in", async () => {
    setPhone("mia-phone");
    for (let i = 0; i < 5; i++) {
      await expect(resetPinWithPassword("wrong", NEW_PIN)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    }
    await expect(resetPinWithPassword(PASSWORD, NEW_PIN)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    setPhone();
    const signIn = () => signInWithPassword({ identifier: "pin_manager", password: PASSWORD });
    await expect(signIn()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });

    await db.rateLimit.deleteMany({ where: { key: { startsWith: "sign-in-fail" } } });
    await signIn();
    expect((await getSession())?.session.managerUntil).not.toBeNull();
  });

  it("password: refused for someone without one", async () => {
    setPhone("ann-phone");
    await expect(resetPinWithPassword("anything", NEW_PIN)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect((await ann()).pinHash).toBe(hashes.pin);
  });
});
