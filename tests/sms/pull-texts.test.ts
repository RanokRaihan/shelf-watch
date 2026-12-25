import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/app/generated/prisma/client";
import { db } from "@/lib/db";
import { addDays, dayToDbDate, todayIn } from "@/lib/pulls/pull-dates";
import { getPullTextSettings, sendDuePullTexts, turnOffMemberPullTexts } from "@/lib/sms/pull-texts";
import { sendSms } from "@/lib/sms/send-sms";
import { localMinuteIn } from "@/lib/sms/send-time";
import { changeMemberRole } from "@/lib/store/roles";

vi.mock("@/lib/sms/send-sms", () => ({ sendSms: vi.fn() }));

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("daily pull texts (database)", () => {
  const STORE = "Pull texts test store";
  const GTIN = "09999999999979";
  const TIMEZONE = "America/New_York";
  let storeId: string;
  let next = 0;

  async function clean() {
    const inStore = { store: { name: STORE } };
    await db.textMessage.deleteMany({ where: inStore });
    await db.pullItem.deleteMany({ where: { gtin: GTIN } });
    await db.product.deleteMany({ where: { gtin: GTIN } });
    await db.roleChange.deleteMany({ where: inStore });
    await db.user.deleteMany({ where: inStore });
    await db.store.deleteMany({ where: { name: STORE } });
  }

  async function person(role: Role, pullTexts = true) {
    next += 1;
    const phone = `+1215555${String(3000 + next)}`;
    return db.user.create({
      data: {
        storeId,
        name: `Texter ${next}`,
        username: `pull_texts_test_${next}`,
        phone,
        verifiedPhone: phone,
        pinHash: "x",
        passwordHash: "hash",
        status: "ACTIVE",
        role,
        pullTexts,
      },
    });
  }

  async function pull(createdById: string, day: string, name: string) {
    await db.pullItem.create({
      data: { storeId, gtin: GTIN, productName: name, pullDate: dayToDbDate(day), createdById },
    });
  }

  // A send time this many minutes ago, rounded down to the 15-minute step.
  async function setSendTime(minutesAgo = 0) {
    const local = localMinuteIn(TIMEZONE, new Date()) - minutesAgo;
    await db.store.update({ where: { id: storeId }, data: { pullTextMinute: Math.floor(local / 15) * 15 } });
  }

  const today = () => todayIn(TIMEZONE);

  beforeAll(async () => {
    process.env.APP_URL = "https://shelfwatch.test";
    await clean();
    await db.product.create({
      data: { gtin: GTIN, barcodeFormat: "UPC_A", barcodeValue: "999999999997", lookupStatus: "NOT_FOUND", lookedUpAt: new Date() },
    });
  });

  beforeEach(async () => {
    await db.textMessage.deleteMany({ where: { store: { name: STORE } } });
    await db.pullItem.deleteMany({ where: { gtin: GTIN } });
    await db.roleChange.deleteMany({ where: { store: { name: STORE } } });
    await db.user.deleteMany({ where: { store: { name: STORE } } });
    await db.store.deleteMany({ where: { name: STORE } });
    storeId = (await db.store.create({ data: { name: STORE, timezone: TIMEZONE } })).id;
    vi.mocked(sendSms).mockReset();
    vi.mocked(sendSms).mockResolvedValue({ status: "SENT", sid: "SM1", segments: 1 });
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  it("texts managers and moderators who are on, once a day", async () => {
    const manager = await person("MANAGER");
    const moderator = await person("MODERATOR");
    await person("MODERATOR", false);
    await person("ASSOCIATE");
    await pull(manager.id, today(), "Milk");
    await pull(manager.id, addDays(today(), -1), "Old bread");
    await setSendTime();

    expect(await sendDuePullTexts()).toMatchObject({ sent: 2, failed: 0, skipped: 0 });
    const phones = vi.mocked(sendSms).mock.calls.map(([to]) => to).sort();
    expect(phones).toEqual([manager.phone, moderator.phone].sort());
    const [, text] = vi.mocked(sendSms).mock.calls[0];
    expect(text).toMatch(/^ShelfWatch: Good (morning|afternoon|evening), Texter! Your store Pull texts test store has 1 item to pull today/);
    expect(text).toMatch(/ 1 overdue\. https:\/\/shelfwatch\.test\/pulls Reply STOP to opt out\.$/);

    expect(await sendDuePullTexts()).toMatchObject({ sent: 0 });
    expect(sendSms).toHaveBeenCalledTimes(2);
  });

  it("sends nothing and records nothing on a day with nothing to pull", async () => {
    const manager = await person("MANAGER");
    await pull(manager.id, addDays(today(), 1), "Tomorrow");
    await setSendTime();
    expect(await sendDuePullTexts()).toMatchObject({ stores: 0, sent: 0 });
    expect(await db.textMessage.count({ where: { storeId } })).toBe(0);
  });

  it("sends nothing and records nothing when only overdue items are left", async () => {
    const manager = await person("MANAGER");
    await pull(manager.id, addDays(today(), -1), "Old bread");
    await setSendTime();
    expect(await sendDuePullTexts()).toMatchObject({ stores: 0, sent: 0 });
    expect(sendSms).not.toHaveBeenCalled();
    expect(await db.textMessage.count({ where: { storeId } })).toBe(0);
  });

  it("waits for the send time and gives up 3 hours after it", async () => {
    const manager = await person("MANAGER");
    await pull(manager.id, today(), "Milk");
    const local = localMinuteIn(TIMEZONE, new Date());
    if (local < 24 * 60 - 30) {
      await db.store.update({ where: { id: storeId }, data: { pullTextMinute: Math.floor(local / 15) * 15 + 30 } });
      expect(await sendDuePullTexts()).toMatchObject({ sent: 0 });
    }
    if (local >= 200) {
      await setSendTime(195);
      expect(await sendDuePullTexts()).toMatchObject({ sent: 0 });
    }
    expect(sendSms).not.toHaveBeenCalled();
  });

  it("skips texts once the month's limit is used", async () => {
    const manager = await person("MANAGER");
    await pull(manager.id, today(), "Milk");
    await db.textMessage.create({
      data: { storeId, userId: manager.id, day: dayToDbDate("2000-01-01"), status: "SENT", segments: 500 },
    });
    await setSendTime();
    expect(await sendDuePullTexts()).toMatchObject({ sent: 0, skipped: 1 });
    expect(sendSms).not.toHaveBeenCalled();
    const row = await db.textMessage.findUniqueOrThrow({
      where: { userId_day: { userId: manager.id, day: dayToDbDate(today()) } },
    });
    expect(row.status).toBe("SKIPPED_LIMIT");
  });

  it("records failures and STOP replies", async () => {
    const manager = await person("MANAGER");
    const moderator = await person("MODERATOR");
    await pull(manager.id, today(), "Milk");
    await setSendTime();
    vi.mocked(sendSms).mockImplementation(async (to) => {
      if (to === manager.phone) return { status: "OPTED_OUT", error: "Twilio 400 (21610)" };
      throw new Error("Twilio 500");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendDuePullTexts()).toMatchObject({ sent: 0, failed: 1, optedOut: 1 });
    const statuses = await db.textMessage.findMany({ where: { storeId }, select: { userId: true, status: true } });
    expect(Object.fromEntries(statuses.map((row) => [row.userId, row.status]))).toEqual({
      [manager.id]: "OPTED_OUT",
      [moderator.id]: "FAILED",
    });
  });

  it("never texts an unverified number, or one that changed since", async () => {
    const manager = await person("MANAGER");
    const moderator = await person("MODERATOR");
    await db.user.update({ where: { id: manager.id }, data: { verifiedPhone: null } });
    await db.user.update({ where: { id: moderator.id }, data: { phone: "+12155552999" } });
    await pull(manager.id, today(), "Milk");
    await setSendTime();
    expect(await sendDuePullTexts()).toMatchObject({ sent: 0 });
    expect(sendSms).not.toHaveBeenCalled();
    const { members } = await getPullTextSettings(storeId);
    expect(members.map((member) => member.on)).toEqual([false, false]);
  });

  it("lets a manager turn off only people in their store", async () => {
    const moderator = await person("MODERATOR");
    await expect(turnOffMemberPullTexts({ storeId: "other" }, moderator.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await turnOffMemberPullTexts({ storeId }, moderator.id);
    expect((await db.user.findUniqueOrThrow({ where: { id: moderator.id } })).pullTexts).toBe(false);
  });

  it("turns texts off when someone is demoted", async () => {
    const manager = await person("MANAGER");
    const moderator = await person("MODERATOR");
    await changeMemberRole({ storeId, userId: manager.id, deviceId: "none" }, moderator.id, "ASSOCIATE");
    expect((await db.user.findUniqueOrThrow({ where: { id: moderator.id } })).pullTexts).toBe(false);
  });
});
