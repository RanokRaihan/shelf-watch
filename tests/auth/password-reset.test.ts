import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  isResetLinkActive,
  requestOwnPasswordReset,
  requestPasswordReset,
  resetPassword,
} from "@/lib/auth/password-reset";
import { hashSecret, verifySecret } from "@/lib/auth/passwords";
import { getSession, type AuthContext } from "@/lib/auth/session";
import { emailLinkOrigin } from "@/lib/core/app-url";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email/send-email";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/validations/password-reset.validation";

const { request, background } = vi.hoisted(() => ({
  request: { ip: "203.0.113.1" },
  background: [] as Promise<unknown>[],
}));

vi.mock("@/lib/email/send-email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "evil.test", "x-forwarded-for": request.ip }),
}));
vi.mock("next/server", () => ({
  after: (task: () => Promise<unknown>) => void background.push(task()),
}));

const sendEmailMock = vi.mocked(sendEmail);
const flush = () => Promise.all(background.splice(0));

afterEach(() => vi.unstubAllEnvs());

describe("password reset input", () => {
  const valid = { token: "t", password: "new-password", confirmPassword: "new-password" };

  it("accepts a matching password and lowercases the identifier", () => {
    expect(resetPasswordSchema.parse(valid)).toEqual(valid);
    expect(forgotPasswordSchema.parse({ identifier: " Ann@Example.com " })).toEqual({
      identifier: "ann@example.com",
    });
  });

  it.each([
    { confirmPassword: "other-password" },
    { password: "short", confirmPassword: "short" },
    { token: "" },
  ])("rejects %j", (change) => {
    expect(resetPasswordSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});

describe("emailLinkOrigin", () => {
  it("never uses the Host header in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "");
    await expect(emailLinkOrigin()).rejects.toThrow("APP_URL");
    vi.stubEnv("APP_URL", "https://shelfwatch.test/");
    expect(await emailLinkOrigin()).toBe("https://shelfwatch.test");
  });
});

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("password reset (database)", () => {
  const EMAIL = "password-reset@example.com";
  const USERNAME = "reset_tester";
  const STORE = "Password reset test store";
  const NEW = "brand-new-password";
  let userId: string;
  let storeId: string;

  async function clean() {
    await db.rateLimit.deleteMany({
      where: {
        OR: ["password-reset", "sign-in-fail", "manager-password"].map((prefix) => ({
          key: { startsWith: prefix },
        })),
      },
    });
    const inStore = { store: { name: STORE } };
    await db.session.deleteMany({ where: { user: inStore } });
    await db.device.deleteMany({ where: inStore });
    await db.user.deleteMany({ where: inStore });
    await db.store.deleteMany({ where: { name: STORE } });
  }

  const lastToken = () =>
    sendEmailMock.mock.lastCall![0].text.match(/\/reset-password\/([\w-]+)/)![1];
  const user = () => db.user.findUniqueOrThrow({ where: { id: userId } });
  async function askForLink(identifier = USERNAME) {
    await requestPasswordReset(identifier);
    await flush();
  }

  beforeEach(async () => {
    vi.stubEnv("APP_URL", "https://shelfwatch.test");
    sendEmailMock.mockReset().mockResolvedValue(undefined);
    await clean();
    const store = await db.store.create({
      data: {
        name: STORE,
        users: {
          create: {
            name: "Tester",
            username: USERNAME,
            phone: "+12155550196",
            email: EMAIL,
            emailVerifiedAt: new Date(),
            passwordHash: await hashSecret("old-password"),
            pinHash: "x",
            status: "ACTIVE",
            role: "MANAGER",
          },
        },
      },
      include: { users: true },
    });
    storeId = store.id;
    userId = store.users[0].id;
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  it.each([USERNAME, EMAIL])("resets with the link asked for by %s, once", async (identifier) => {
    await askForLink(identifier);
    const token = lastToken();
    expect(sendEmailMock.mock.lastCall![0].to).toBe(EMAIL);
    expect((await db.passwordResetToken.findFirstOrThrow({ where: { userId } })).tokenHash).not.toBe(token);

    expect(await isResetLinkActive(token)).toBe(true);
    expect(await isResetLinkActive(token)).toBe(true);
    await resetPassword(token, NEW);
    await flush();

    expect(await verifySecret(NEW, (await user()).passwordHash!)).toBe(true);
    expect(sendEmailMock.mock.lastCall![0].subject).toContain("was changed");
    expect(await isResetLinkActive(token)).toBe(false);
    await expect(resetPassword(token, "another-one")).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("lets only one of two parallel submits through", async () => {
    await askForLink();
    const token = lastToken();
    const results = await Promise.allSettled([
      resetPassword(token, NEW),
      resetPassword(token, "other-new-password"),
    ]);
    await flush();
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  });

  it("refuses an expired link", async () => {
    await askForLink();
    await db.passwordResetToken.update({ where: { userId }, data: { expiresAt: new Date(Date.now() - 1) } });
    expect(await isResetLinkActive(lastToken())).toBe(false);
    await expect(resetPassword(lastToken(), NEW)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("makes the old link useless when a new one is sent", async () => {
    await askForLink();
    const old = lastToken();
    await askForLink();
    expect(await isResetLinkActive(old)).toBe(false);
    expect(await isResetLinkActive(lastToken())).toBe(true);
  });

  it.each([
    { emailVerifiedAt: null },
    { status: "DISABLED" as const },
    { passwordHash: null },
  ])("sends nothing and refuses an older link for %j", async (change) => {
    await askForLink();
    const token = lastToken();
    await db.user.update({ where: { id: userId }, data: change });
    sendEmailMock.mockClear();
    await askForLink();
    expect(sendEmailMock).not.toHaveBeenCalled();
    await expect(resetPassword(token, NEW)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("answers an unknown account the same way", async () => {
    await expect(askForLink("nobody_here")).resolves.toBeUndefined();
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it("ends sessions, keeps devices and clears only this user's wrong-password counts", async () => {
    const device = await db.device.create({
      data: { storeId, userId, tokenHash: "password-reset-test", approvedAt: new Date() },
    });
    await db.session.create({
      data: {
        id: "password-reset-test",
        userId,
        deviceId: device.id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const windowStart = new Date();
    const own = [
      `sign-in-fail:user:${userId}`,
      `sign-in-fail:user:${userId}:ip:1.2.3.4`,
      `sign-in-fail-daily:user:${userId}:ip:1.2.3.4`,
      `manager-password:user:${userId}`,
    ];
    const other = "sign-in-fail:user:someone-else";
    await db.rateLimit.createMany({ data: [...own, other].map((key) => ({ key, windowStart })) });

    await askForLink();
    await resetPassword(lastToken(), NEW);
    await flush();

    expect(await db.session.count({ where: { userId } })).toBe(0);
    expect((await db.device.findUniqueOrThrow({ where: { id: device.id } })).revokedAt).toBeNull();
    const left = await db.rateLimit.findMany({ where: { key: { in: [...own, other] } } });
    expect(left.map((row) => row.key)).toEqual([other]);
  });

  it("limits links per user across IPs", async () => {
    for (let i = 1; i <= 4; i++) {
      request.ip = `203.0.113.${i}`;
      await askForLink();
    }
    request.ip = "203.0.113.1";
    expect(sendEmailMock).toHaveBeenCalledTimes(3);
  });

  it("limits requests per IP", async () => {
    for (let i = 0; i < 5; i++) await askForLink("nobody_here");
    await expect(askForLink("nobody_here")).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("tells a signed-in manager to verify first", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: userId } } as AuthContext);
    await requestOwnPasswordReset();
    expect(await isResetLinkActive(lastToken())).toBe(true);
    await db.user.update({ where: { id: userId }, data: { emailVerifiedAt: null } });
    await expect(requestOwnPasswordReset()).rejects.toThrow("Verify your email first");
  });

  it("drops the link when the email can't be sent", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    sendEmailMock.mockRejectedValueOnce(new Error("down"));
    await askForLink();
    expect(await db.passwordResetToken.count({ where: { userId } })).toBe(0);
  });
});
