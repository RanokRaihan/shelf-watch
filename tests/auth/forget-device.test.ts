import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { DEVICE_COOKIE, SESSION_COOKIE } from "@/lib/auth/auth-config";
import { forgetDevice } from "@/lib/auth/forget-device";
import { rejoinStore } from "@/lib/auth/join";
import { hashSecret } from "@/lib/auth/passwords";
import { getDevice, getSession } from "@/lib/auth/session";
import { hashToken } from "@/lib/auth/tokens";
import { unlockWithPin } from "@/lib/auth/unlock";
import { db } from "@/lib/db";

const { jar } = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.51" }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: async () => {} }));

it("does nothing on a phone with no cookies", async () => {
  jar.clear();
  await expect(forgetDevice()).resolves.toBeUndefined();
});

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("Forget this phone (database)", () => {
  const STORE = "Forget device test store";
  const INVITE = "forget-device-test-invite";
  const PIN = "1111";
  const PHONE = "forget-this-phone";
  const OTHER_PHONE = "forget-other-phone";
  let pinHash: string;
  let userId: string;
  let otherDeviceId: string;

  const thisDevice = () => db.device.findUniqueOrThrow({ where: { tokenHash: hashToken(PHONE) } });
  const askForReset = (newDeviceTokenHash: string | null) =>
    db.pinResetRequest.create({
      data: {
        userId, pinHash, code: "1234", newDeviceTokenHash,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

  async function clean() {
    const inStore = { store: { name: STORE } };
    await db.rateLimit.deleteMany({ where: { key: { startsWith: "rejoin" } } });
    await db.session.deleteMany({ where: { user: inStore } });
    await db.device.deleteMany({ where: inStore });
    await db.storeInvite.deleteMany({ where: inStore });
    await db.user.deleteMany({ where: inStore });
    await db.store.deleteMany({ where: { name: STORE } });
  }

  beforeEach(async () => {
    await clean();
    pinHash ??= await hashSecret(PIN);
    const storeId = (await db.store.create({ data: { name: STORE } })).id;
    userId = (
      await db.user.create({
        data: {
          storeId, name: "Ann", username: "forget_ann", phone: "+12155550191",
          pinHash, status: "ACTIVE",
        },
      })
    ).id;
    await db.storeInvite.create({ data: { storeId, createdById: userId, token: INVITE } });
    const device = { storeId, userId, approvedAt: new Date() };
    await db.device.create({ data: { ...device, tokenHash: hashToken(PHONE) } });
    otherDeviceId = (
      await db.device.create({ data: { ...device, tokenHash: hashToken(OTHER_PHONE) } })
    ).id;
    jar.clear();
    jar.set(DEVICE_COOKIE, PHONE);
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  it("revokes an unlocked phone, ends its session and clears both cookies", async () => {
    await unlockWithPin({ pin: PIN });
    const { id } = await thisDevice();
    await forgetDevice();

    expect((await thisDevice()).revokedAt).not.toBeNull();
    expect(await db.session.count({ where: { deviceId: id } })).toBe(0);
    expect(jar.size).toBe(0);
  });

  it("works from the PIN screen, and the old token stays dead", async () => {
    await forgetDevice();
    expect(await getDevice()).toEqual({ state: "none" });

    jar.set(DEVICE_COOKIE, PHONE);
    expect(await getDevice()).toEqual({ state: "revoked" });
    await expect(unlockWithPin({ pin: PIN })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("finds the phone by its session when the device cookie is missing", async () => {
    await unlockWithPin({ pin: PIN });
    jar.delete(DEVICE_COOKIE);
    await forgetDevice();
    expect((await thisDevice()).revokedAt).not.toBeNull();
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });

  it("leaves the person's other phone signed in", async () => {
    await db.session.create({
      data: {
        id: hashToken("forget-other-session"), userId, deviceId: otherDeviceId,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await forgetDevice();

    jar.set(DEVICE_COOKIE, OTHER_PHONE);
    jar.set(SESSION_COOKIE, "forget-other-session");
    expect(await getSession()).toMatchObject({ user: { id: userId } });
  });

  it("drops a PIN reset from a trusted phone but keeps one from a new phone", async () => {
    await askForReset(null);
    await forgetDevice();
    expect(await db.pinResetRequest.count({ where: { userId } })).toBe(0);

    await askForReset(hashToken("forget-new-phone"));
    jar.set(DEVICE_COOKIE, OTHER_PHONE);
    await forgetDevice();
    expect(await db.pinResetRequest.count({ where: { userId } })).toBe(1);
  });

  it("keeps the first revoke time when called again with the old cookie", async () => {
    await forgetDevice();
    const { revokedAt } = await thisDevice();
    jar.set(DEVICE_COOKIE, PHONE);
    await forgetDevice();
    expect((await thisDevice()).revokedAt).toEqual(revokedAt);
  });

  it("lets the person log in again through the store QR", async () => {
    await forgetDevice();
    await rejoinStore({ token: INVITE, username: "forget_ann", pin: PIN });
    expect(await getSession()).toMatchObject({ user: { id: userId } });
  });
});
