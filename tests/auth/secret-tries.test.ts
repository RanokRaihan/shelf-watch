import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { DEVICE_COOKIE, SESSION_COOKIE } from "@/lib/auth/auth-config";
import { rejoinStore } from "@/lib/auth/join";
import { confirmManagerPassword } from "@/lib/auth/manager-access";
import { checkPassword } from "@/lib/auth/password-check";
import { hashSecret, verifySecret } from "@/lib/auth/passwords";
import { hashToken } from "@/lib/auth/tokens";
import { unlockWithPin } from "@/lib/auth/unlock";
import { db } from "@/lib/db";

const { jar, request } = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  request: { ip: "203.0.113.61" },
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": request.ip }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: async () => {} }));
// Real hashing, but counted: a guess only matters if it's compared with the real hash.
vi.mock("@/lib/auth/passwords", async (original) => {
  const real = await original<typeof import("@/lib/auth/passwords")>();
  return { ...real, verifySecret: vi.fn(real.verifySecret) };
});

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("wrong PIN and password limits (database)", () => {
  const STORE = "Secret tries test store";
  const INVITE = "secret-tries-test-invite";
  const USERNAME = "secret_tries";
  const PHONE = "secret-tries-phone";
  const SESSION = "secret-tries-session";
  const PIN = "1111";
  const PASSWORD = "right-password";
  const BURST = 8;
  let pinHash: string;
  let passwordHash: string;
  let userId: string;

  const user = () => db.user.findUniqueOrThrow({ where: { id: userId } });
  const compared = (hash: string) =>
    vi.mocked(verifySecret).mock.calls.filter((call) => call[1] === hash).length;
  const burst = (run: () => Promise<unknown>) =>
    Promise.allSettled(Array.from({ length: BURST }, run));
  const rejoin = (pin: string) => {
    jar.clear();
    return rejoinStore({ token: INVITE, username: USERNAME, pin });
  };
  const addMisses = (key: string, count: number) =>
    db.rateLimit.create({ data: { key, windowStart: new Date(Date.now() - 2 * 60 * 60_000), count } });

  async function signIn() {
    const device = await db.device.findUniqueOrThrow({ where: { tokenHash: hashToken(PHONE) } });
    await db.session.create({
      data: {
        id: hashToken(SESSION), userId, deviceId: device.id,
        expiresAt: new Date(Date.now() + 60 * 60_000),
      },
    });
    jar.set(SESSION_COOKIE, SESSION);
  }

  async function clean() {
    const inStore = { store: { name: STORE } };
    await db.rateLimit.deleteMany({
      where: {
        OR: ["rejoin", "sign-in-fail", "manager-password"].map((prefix) => ({
          key: { startsWith: prefix },
        })),
      },
    });
    await db.session.deleteMany({ where: { user: inStore } });
    await db.device.deleteMany({ where: inStore });
    await db.storeInvite.deleteMany({ where: inStore });
    await db.user.deleteMany({ where: inStore });
    await db.store.deleteMany({ where: { name: STORE } });
  }

  beforeEach(async () => {
    await clean();
    pinHash ??= await hashSecret(PIN);
    passwordHash ??= await hashSecret(PASSWORD);
    const storeId = (await db.store.create({ data: { name: STORE } })).id;
    userId = (
      await db.user.create({
        data: {
          storeId, name: "Ann", username: USERNAME, phone: "+12155550187",
          pinHash, passwordHash, status: "ACTIVE", role: "MANAGER",
        },
      })
    ).id;
    await db.storeInvite.create({ data: { storeId, createdById: userId, token: INVITE } });
    await db.device.create({
      data: { storeId, userId, tokenHash: hashToken(PHONE), approvedAt: new Date() },
    });
    jar.clear();
    jar.set(DEVICE_COOKIE, PHONE);
    vi.mocked(verifySecret).mockClear();
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  it("compares at most 5 PINs in a parallel unlock burst, then locks", async () => {
    await burst(() => unlockWithPin({ pin: "9999" }));
    expect(compared(pinHash)).toBe(5);
    expect((await user()).failedPinAttempts).toBe(5);
    await expect(unlockWithPin({ pin: PIN })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it.each([
    [4, 1],
    [9, 5],
    [14, 15],
    [19, 15],
  ])("after %i misses the next one locks for %i min", async (failedPinAttempts, minutes) => {
    await db.user.update({ where: { id: userId }, data: { failedPinAttempts } });
    await expect(unlockWithPin({ pin: "9999" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const left = (await user()).lockedUntil!.getTime() - Date.now();
    expect(Math.ceil(left / 60_000)).toBe(minutes);
  });

  it("a correct PIN on the last try unlocks and resets the count", async () => {
    await db.user.update({ where: { id: userId }, data: { failedPinAttempts: 4 } });
    await unlockWithPin({ pin: PIN });
    expect(await user()).toMatchObject({ failedPinAttempts: 0, lockedUntil: null });
  });

  it("QR login misses are limited and never lock the member's own phone", async () => {
    await burst(() => rejoin("9999"));
    expect(compared(pinHash)).toBe(5);
    expect(await user()).toMatchObject({ failedPinAttempts: 0, lockedUntil: null });
    await expect(rejoin(PIN)).rejects.toThrow("Wrong username or PIN.");
    jar.clear();
    jar.set(DEVICE_COOKIE, PHONE);
    await expect(unlockWithPin({ pin: PIN })).resolves.toBeUndefined();
  });

  it("refuses the right PIN through the QR after 10 misses in a day, from any IP", async () => {
    await addMisses(`rejoin-fail:user:${userId}`, 10);
    request.ip = "203.0.113.62";
    await expect(rejoin(PIN)).rejects.toThrow("Wrong username or PIN.");
    request.ip = "203.0.113.61";
    expect(compared(pinHash)).toBe(0);
  });

  it("correct QR logins don't use up the limit", async () => {
    for (let i = 0; i < 6; i++) await rejoin(PIN);
    expect(compared(pinHash)).toBe(6);
  });

  it("compares at most 5 manager passwords in a burst, then ends the session", async () => {
    await signIn();
    await burst(() => confirmManagerPassword({ password: "wrong-password", next: "/manage" }));
    expect(compared(passwordHash)).toBeLessThanOrEqual(5);
    expect(await db.session.count({ where: { userId } })).toBe(0);
  });

  it("pauses manager access after 20 misses in a day, even with the right password", async () => {
    await signIn();
    await addMisses(`manager-password:user:${userId}`, 20);
    await expect(
      confirmManagerPassword({ password: PASSWORD, next: "/manage" }),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(compared(passwordHash)).toBe(0);
  });

  it("a correct manager password gives access and isn't counted", async () => {
    await signIn();
    await confirmManagerPassword({ password: PASSWORD, next: "/manage" });
    const session = await db.session.findFirstOrThrow({ where: { userId } });
    expect(session.managerUntil!.getTime()).toBeGreaterThan(Date.now());
    expect(session.failedPasswordAttempts).toBe(0);
    const counted = await db.rateLimit.findFirst({ where: { key: `manager-password:user:${userId}` } });
    expect(counted?.count).toBe(0);
  });

  it("compares at most 5 sign-in passwords in a burst, and correct ones aren't counted", async () => {
    const check = (password: string) => checkPassword({ id: userId, passwordHash }, password, request.ip);
    for (let i = 0; i < 6; i++) expect(await check(PASSWORD)).toBe(true);
    vi.mocked(verifySecret).mockClear();
    await burst(() => check("wrong-password"));
    expect(compared(passwordHash)).toBe(5);
    expect(await check(PASSWORD)).toBe(false);
  });
});
