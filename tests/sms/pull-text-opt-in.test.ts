import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { mapPrismaError } from "@/lib/core/errors";
import { db } from "@/lib/db";
import { PULL_TEXT_CONSENT } from "@/lib/sms/pull-text-consent";
import {
  changeOwnPhone,
  confirmPhoneCode,
  getOwnPullTexts,
  restartHelp,
  turnOffOwnPullTexts,
  turnOnOwnPullTexts,
} from "@/lib/sms/pull-text-opt-in";
import { turnOffMemberPullTexts } from "@/lib/sms/pull-texts";
import { sendSms } from "@/lib/sms/send-sms";
import { MONTHLY_CODE_SEGMENT_LIMIT, MONTHLY_SEGMENT_LIMIT } from "@/lib/sms/sms-config";
import { reserveText } from "@/lib/sms/text-log";
import { changeMemberRole } from "@/lib/store/roles";

vi.mock("@/lib/sms/send-sms", () => ({ sendSms: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.71" }),
}));
const sendSmsMock = vi.mocked(sendSms);

describe("consent wording", () => {
  it("is the approved text", () => {
    expect(PULL_TEXT_CONSENT).toBe(
      "Text me a daily pull reminder from ShelfWatch. Up to 1 message a day. Message and data rates may apply. Reply STOP to stop, HELP for help.",
    );
  });
});

describe("START help", () => {
  it("names our number when it's known", () => {
    vi.stubEnv("TWILIO_FROM", "+18005550100");
    expect(restartHelp()).toBe("Text START to (800) 555-0100");
    vi.stubEnv("TWILIO_FROM", "");
    expect(restartHelp()).toBe("Text START to the number our texts come from");
    vi.unstubAllEnvs();
  });
});

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("pull text opt-in (database)", () => {
  const STORE = "Pull text opt-in test store";
  const PHONE = "+12155554001";
  const OTHER = "+12155554002";
  let storeId: string;
  let userId: string;
  let managerId: string;

  async function clean() {
    const inStore = { store: { name: STORE } };
    await db.rateLimit.deleteMany({
      where: { OR: [{ key: { startsWith: "phone-code:" } }, { key: { startsWith: "phone-change:" } }] },
    });
    await db.textMessage.deleteMany({ where: inStore });
    await db.roleChange.deleteMany({ where: inStore });
    await db.user.deleteMany({ where: inStore });
    await db.store.deleteMany({ where: { name: STORE } });
  }

  const lastCode = () => sendSmsMock.mock.lastCall![1].match(/\d{6}/)![0];
  const wrong = (code: string) => (code === "000000" ? "111111" : "000000");
  const user = () => db.user.findUniqueOrThrow({ where: { id: userId } });
  const consents = () => db.pullTextConsent.findMany({ where: { userId } });
  const skipWait = () =>
    db.phoneVerification.update({ where: { userId }, data: { createdAt: new Date(Date.now() - 2 * 60_000) } });

  async function turnOnWithCode() {
    await turnOnOwnPullTexts(userId);
    await confirmPhoneCode(userId, lastCode());
  }

  beforeEach(async () => {
    sendSmsMock.mockReset().mockResolvedValue({ status: "SENT", sid: "SM1", segments: 1 });
    await clean();
    storeId = (await db.store.create({ data: { name: STORE } })).id;
    const base = { storeId, name: "Tester", pinHash: "x", passwordHash: "x", status: "ACTIVE", emailVerifiedAt: new Date() } as const;
    userId = (await db.user.create({ data: { ...base, username: "opt_in_mod", phone: PHONE, role: "MODERATOR" } })).id;
    managerId = (
      await db.user.create({ data: { ...base, username: "opt_in_mgr", phone: "+12155554003", role: "MANAGER" } })
    ).id;
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  it("stays off until the right code, then saves the consent", async () => {
    expect(await turnOnOwnPullTexts(userId)).toEqual({ status: "code-sent" });
    expect(sendSmsMock).toHaveBeenCalledExactlyOnceWith(
      PHONE,
      `ShelfWatch: your code is ${lastCode()}. It expires in 10 minutes. Do not share it with anyone.`,
    );
    expect((await user()).pullTexts).toBe(false);
    expect(await getOwnPullTexts(userId)).toMatchObject({ on: false, hasActiveCode: true });
    const row = await db.phoneVerification.findUniqueOrThrow({ where: { userId } });
    expect(row.codeHash).not.toContain(lastCode());
    expect(await consents()).toEqual([]);

    await confirmPhoneCode(userId, lastCode());
    expect(await user()).toMatchObject({ pullTexts: true, verifiedPhone: PHONE });
    expect(await getOwnPullTexts(userId)).toMatchObject({ on: true, isVerified: true, hasActiveCode: false });
    expect(await consents()).toEqual([
      expect.objectContaining({ phone: PHONE, wording: PULL_TEXT_CONSENT, agreedAt: expect.any(Date) }),
    ]);
    expect(await db.textMessage.findMany({ where: { userId } })).toEqual([
      expect.objectContaining({ kind: "PHONE_CODE", day: null, status: "SENT", segments: 1 }),
    ]);
    await expect(confirmPhoneCode(userId, lastCode())).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("skips the code for a verified number, also after a manager turned it off", async () => {
    await turnOnWithCode();
    await turnOffMemberPullTexts({ storeId }, userId);
    expect(await getOwnPullTexts(userId)).toMatchObject({ on: false, isVerified: true });
    expect(await turnOnOwnPullTexts(userId)).toEqual({ status: "on" });
    expect(sendSmsMock).toHaveBeenCalledTimes(1);
    expect(await consents()).toHaveLength(2);
    // Already on: nothing new to agree to.
    await turnOnOwnPullTexts(userId);
    expect(await consents()).toHaveLength(2);
  });

  it("refuses the right code after 5 wrong ones, sent in parallel or not", async () => {
    await turnOnOwnPullTexts(userId);
    const guess = wrong(lastCode());
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => confirmPhoneCode(userId, guess)));
    expect(results.every((result) => result.status === "rejected")).toBe(true);
    expect((await db.phoneVerification.findUniqueOrThrow({ where: { userId } })).attempts).toBe(5);
    await expect(confirmPhoneCode(userId, lastCode())).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await user()).pullTexts).toBe(false);
  });

  it("refuses an expired or cancelled code", async () => {
    await turnOnOwnPullTexts(userId);
    await db.phoneVerification.update({ where: { userId }, data: { expiresAt: new Date(Date.now() - 1) } });
    await expect(confirmPhoneCode(userId, lastCode())).rejects.toMatchObject({ code: "CONFLICT" });

    await skipWait();
    await turnOnOwnPullTexts(userId);
    await turnOffOwnPullTexts(userId);
    await expect(confirmPhoneCode(userId, lastCode())).rejects.toMatchObject({ code: "CONFLICT" });
    // Cancelling doesn't skip the wait.
    await expect(turnOnOwnPullTexts(userId)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("turns off and needs a new code when the number changes", async () => {
    await turnOnWithCode();
    await changeOwnPhone(userId, PHONE);
    expect((await user()).pullTexts).toBe(true);

    await changeOwnPhone(userId, OTHER);
    expect(await user()).toMatchObject({ phone: OTHER, verifiedPhone: null, pullTexts: false });
    expect(await turnOnOwnPullTexts(userId)).toEqual({ status: "code-sent" });
    expect(sendSmsMock.mock.lastCall![0]).toBe(OTHER);
  });

  it("never verifies a new number with a code for the old one", async () => {
    await turnOnOwnPullTexts(userId);
    await db.user.update({ where: { id: userId }, data: { phone: OTHER } });
    await expect(confirmPhoneCode(userId, lastCode())).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await user()).toMatchObject({ verifiedPhone: null, pullTexts: false });
  });

  it("reports a taken number on the phone field", async () => {
    const error = await changeOwnPhone(userId, "+12155554003").catch((err) => err);
    expect(mapPrismaError(error)?.error.fieldErrors).toHaveProperty("phone");
    expect((await user()).phone).toBe(PHONE);
  });

  it("limits how often codes are sent", async () => {
    await turnOnOwnPullTexts(userId);
    await expect(turnOnOwnPullTexts(userId)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    for (let sent = 1; sent < 5; sent++) {
      await skipWait();
      await turnOnOwnPullTexts(userId);
    }
    await skipWait();
    await expect(turnOnOwnPullTexts(userId)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(sendSmsMock).toHaveBeenCalledTimes(5);
  });

  it("sends no code once the month's limit is used", async () => {
    await db.textMessage.create({
      data: { storeId, userId: managerId, day: new Date("2000-01-01"), status: "SENT", segments: MONTHLY_SEGMENT_LIMIT },
    });
    await expect(turnOnOwnPullTexts(userId)).rejects.toThrow(/text limit/);
    expect(sendSmsMock).not.toHaveBeenCalled();
  });

  it("needs a verified email before a code is sent", async () => {
    await db.user.update({ where: { id: userId }, data: { emailVerifiedAt: null } });
    expect(await getOwnPullTexts(userId)).toMatchObject({ needsEmail: true });
    await expect(turnOnOwnPullTexts(userId)).rejects.toThrow("Verify your email first");
    expect(sendSmsMock).not.toHaveBeenCalled();
    expect(await db.textMessage.count({ where: { userId } })).toBe(0);
  });

  it("doesn't need a verified email for a number that's already verified", async () => {
    await db.user.update({ where: { id: userId }, data: { emailVerifiedAt: null, verifiedPhone: PHONE } });
    expect(await getOwnPullTexts(userId)).toMatchObject({ needsEmail: false });
    expect(await turnOnOwnPullTexts(userId)).toEqual({ status: "on" });
  });

  const useCodes = (segments: number) =>
    db.textMessage.create({ data: { storeId, userId: managerId, kind: "PHONE_CODE", status: "SENT", segments } });

  it("stops codes at their own share and leaves room for daily texts", async () => {
    await useCodes(MONTHLY_CODE_SEGMENT_LIMIT);
    await expect(turnOnOwnPullTexts(userId)).rejects.toThrow(/text limit/);
    expect(sendSmsMock).not.toHaveBeenCalled();
    const daily = { storeId, userId, kind: "PULL_TEXT", day: new Date("2000-01-01"), segments: 1 } as const;
    expect(await reserveText(daily, new Date())).toMatchObject({ status: "reserved" });
  });

  it("keeps parallel codes within the share", async () => {
    await useCodes(MONTHLY_CODE_SEGMENT_LIMIT - 2);
    const code = { storeId, userId, kind: "PHONE_CODE", day: null, segments: 1 } as const;
    const results = await Promise.all(Array.from({ length: 6 }, () => reserveText(code, new Date())));
    expect(results.filter((result) => result.status === "reserved")).toHaveLength(2);
  });

  it("limits codes per IP without using up the app's daily codes", async () => {
    const day = 24 * 60 * 60_000;
    const windowStart = new Date(Date.now() - (Date.now() % day));
    await db.rateLimit.create({ data: { key: "phone-code:ip:203.0.113.71", windowStart, count: 9 } });
    await turnOnOwnPullTexts(userId);
    await expect(turnOnOwnPullTexts(managerId)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(sendSmsMock).toHaveBeenCalledTimes(1);
    expect((await db.rateLimit.findFirstOrThrow({ where: { key: "phone-code:app" } })).count).toBe(1);
  });

  it("explains STOP and other failures, and stays off", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendSmsMock.mockResolvedValueOnce({ status: "OPTED_OUT", error: "Twilio 400 (21610)" });
    await expect(turnOnOwnPullTexts(userId)).rejects.toThrow(/replied STOP before\. Text START to .+ then try again/);
    sendSmsMock.mockRejectedValueOnce(new Error("Twilio 500"));
    await expect(turnOnOwnPullTexts(userId)).rejects.toThrow("Couldn't send the code");
    expect(await getOwnPullTexts(userId)).toMatchObject({ on: false, hasActiveCode: false });
  });

  it("refuses associates, also when demoted while a code waits", async () => {
    await turnOnOwnPullTexts(userId);
    await changeMemberRole({ storeId, userId: managerId, deviceId: "none" }, userId, "ASSOCIATE");
    await expect(confirmPhoneCode(userId, lastCode())).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(turnOnOwnPullTexts(userId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await user()).pullTexts).toBe(false);
  });
});
