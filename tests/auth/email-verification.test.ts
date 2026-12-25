import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  changeUnverifiedEmail,
  getEmailVerification,
  sendVerificationCode,
  verifyEmailCode,
} from "@/lib/auth/email-verification";
import { mapPrismaError } from "@/lib/core/errors";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email/send-email";
import { verifyEmailSchema } from "@/lib/validations/email-verification.validation";

vi.mock("@/lib/email/send-email", () => ({ sendEmail: vi.fn() }));
const sendEmailMock = vi.mocked(sendEmail);

describe("email code input", () => {
  it.each(["", "12345", "1234567", "12a456"])("rejects %j", (code) => {
    expect(verifyEmailSchema.safeParse({ code }).success).toBe(false);
  });

  it("removes spaces and keeps leading zeros", () => {
    expect(verifyEmailSchema.parse({ code: " 012 345 " })).toEqual({ code: "012345" });
  });
});

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("email verification (database)", () => {
  const EMAIL = "email-verification-a@example.com";
  const OTHER = "email-verification-b@example.com";
  const STORE = "Email verification test store";
  let userId: string;

  async function clean() {
    await db.rateLimit.deleteMany({ where: { key: { startsWith: "email-code:" } } });
    await db.user.deleteMany({ where: { store: { name: STORE } } });
    await db.store.deleteMany({ where: { name: STORE } });
  }

  const lastCode = () => sendEmailMock.mock.lastCall![0].text.match(/\d{6}/)![0];
  const wrong = (code: string) => (code === "000000" ? "111111" : "000000");
  const age = (data: { createdAt?: Date; expiresAt?: Date }) =>
    db.emailVerification.update({ where: { userId }, data });
  const skipWait = () => age({ createdAt: new Date(Date.now() - 2 * 60_000) });
  const user = () => db.user.findUniqueOrThrow({ where: { id: userId } });

  beforeEach(async () => {
    sendEmailMock.mockReset().mockResolvedValue(undefined);
    await clean();
    const person = { name: "Tester", pinHash: "x", status: "ACTIVE", role: "MANAGER" } as const;
    const store = await db.store.create({
      data: {
        name: STORE,
        users: {
          create: { ...person, username: "email_tester", phone: "+12155550198", email: EMAIL },
        },
      },
      include: { users: true },
    });
    userId = store.users[0].id;
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  it("verifies with the emailed code and stores only its hash", async () => {
    expect(await getEmailVerification(userId)).toEqual({ email: EMAIL, hasActiveCode: false });
    await sendVerificationCode(userId);
    expect(sendEmailMock.mock.lastCall![0].to).toBe(EMAIL);
    expect(await getEmailVerification(userId)).toEqual({ email: EMAIL, hasActiveCode: true });
    const row = await db.emailVerification.findUniqueOrThrow({ where: { userId } });
    expect(row.codeHash).not.toContain(lastCode());

    await verifyEmailCode(userId, lastCode());
    expect((await user()).emailVerifiedAt).toBeInstanceOf(Date);
    expect(await getEmailVerification(userId)).toBeNull();
    expect(await db.emailVerification.count({ where: { userId } })).toBe(0);
    await expect(sendVerificationCode(userId)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(changeUnverifiedEmail(userId, OTHER)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await user()).email).toBe(EMAIL);
  });

  it("refuses the right code after 5 wrong ones", async () => {
    await sendVerificationCode(userId);
    const code = lastCode();
    for (let left = 4; left > 0; left--) {
      await expect(verifyEmailCode(userId, wrong(code))).rejects.toThrow(`${left} `);
    }
    await expect(verifyEmailCode(userId, wrong(code))).rejects.toThrow("Too many wrong codes");
    await expect(verifyEmailCode(userId, code)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await user()).emailVerifiedAt).toBeNull();
    expect(await getEmailVerification(userId)).toMatchObject({ hasActiveCode: false });
  });

  it("counts parallel guesses", async () => {
    await sendVerificationCode(userId);
    const guess = wrong(lastCode());
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => verifyEmailCode(userId, guess)),
    );
    expect(results.every((result) => result.status === "rejected")).toBe(true);
    const row = await db.emailVerification.findUniqueOrThrow({ where: { userId } });
    expect(row.attempts).toBe(5);
  });

  it("refuses an expired code", async () => {
    await sendVerificationCode(userId);
    await age({ expiresAt: new Date(Date.now() - 1) });
    await expect(verifyEmailCode(userId, lastCode())).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await getEmailVerification(userId)).toMatchObject({ hasActiveCode: false });
  });

  it("makes the old code useless when a new one is sent", async () => {
    await sendVerificationCode(userId);
    const old = lastCode();
    await skipWait();
    await sendVerificationCode(userId);
    if (old !== lastCode()) await expect(verifyEmailCode(userId, old)).rejects.toThrow("Wrong code");
    await verifyEmailCode(userId, lastCode());
    expect((await user()).emailVerifiedAt).not.toBeNull();
  });

  it("changes the email and never verifies it with a code for the old one", async () => {
    await sendVerificationCode(userId);
    await db.user.update({ where: { id: userId }, data: { email: OTHER } });
    expect(await getEmailVerification(userId)).toEqual({ email: OTHER, hasActiveCode: false });
    await expect(verifyEmailCode(userId, lastCode())).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await user()).emailVerifiedAt).toBeNull();

    // The first address just got a code, so going back to it waits too.
    await expect(changeUnverifiedEmail(userId, EMAIL.toUpperCase())).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await skipWait();
    expect(await changeUnverifiedEmail(userId, EMAIL.toUpperCase())).toEqual({ sent: true });
  });

  it("sends the code to the new address right after a change", async () => {
    await sendVerificationCode(userId);
    expect(await changeUnverifiedEmail(userId, ` ${OTHER.toUpperCase()} `)).toEqual({ sent: true });
    expect(sendEmailMock.mock.lastCall![0].to).toBe(OTHER);
    await verifyEmailCode(userId, lastCode());
    expect(await user()).toMatchObject({ email: OTHER, emailVerifiedAt: expect.any(Date) });
  });

  it("reports a taken email on the email field", async () => {
    const { storeId } = await user();
    await db.user.create({
      data: {
        storeId, name: "Other", username: "email_tester_2", phone: "+12155550197", pinHash: "x", email: OTHER,
      },
    });
    const error = await changeUnverifiedEmail(userId, OTHER).catch((err) => err);
    expect(mapPrismaError(error)?.error.fieldErrors).toHaveProperty("email");
    expect((await user()).email).toBe(EMAIL);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it("limits how often codes are sent", async () => {
    await sendVerificationCode(userId);
    await expect(sendVerificationCode(userId)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    for (let sent = 1; sent < 5; sent++) {
      await skipWait();
      await sendVerificationCode(userId);
    }
    await skipWait();
    await expect(sendVerificationCode(userId)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(sendEmailMock).toHaveBeenCalledTimes(5);
  });

  it("drops the code when the email can't be sent", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    sendEmailMock.mockRejectedValueOnce(new Error("down"));
    await expect(sendVerificationCode(userId)).rejects.toMatchObject({ code: "INTERNAL" });
    expect(await getEmailVerification(userId)).toEqual({ email: EMAIL, hasActiveCode: false });
    await sendVerificationCode(userId);
    expect(await getEmailVerification(userId)).toMatchObject({ hasActiveCode: true });
  });
});
