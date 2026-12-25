import "server-only";

import type { Role, TextMessageStatus } from "@/app/generated/prisma/client";
import { emailLinkOrigin } from "@/lib/core/app-url";
import { AppError } from "@/lib/core/errors";
import { db } from "@/lib/db";
import { greetingFor, hourIn } from "@/lib/format/greeting";
import { countPullBuckets, listTodayPullNames } from "@/lib/pulls/pull-items";
import { dayToDbDate, todayIn } from "@/lib/pulls/pull-dates";
import { pullTextMessage } from "@/lib/sms/pull-text-message";
import { gettingPullTexts, RECEIVING_ROLES } from "@/lib/sms/pull-text-opt-in";
import { isSendDue, localMinuteIn, monthStart } from "@/lib/sms/send-time";
import { MONTHLY_SEGMENT_LIMIT } from "@/lib/sms/sms-config";
import { reserveText, segmentsThisMonth, sendReservedText } from "@/lib/sms/text-log";

// The daily pull text: when it goes out, and what managers see and set.

export type PullTextRun = { stores: number; sent: number; failed: number; optedOut: number; skipped: number };

/** The cron entry point: texts everyone whose store's send time has come and who wasn't texted today. */
export async function sendDuePullTexts(now: Date = new Date()): Promise<PullTextRun> {
  const run: PullTextRun = { stores: 0, sent: 0, failed: 0, optedOut: 0, skipped: 0 };
  const stores = await db.store.findMany({
    where: { pullTextMinute: { not: null } },
    select: { id: true, name: true, timezone: true, pullTextMinute: true },
  });
  const due = stores.filter((store) =>
    isSendDue(store.pullTextMinute!, localMinuteIn(store.timezone, now)),
  );
  if (due.length === 0) return run;
  const link = `${await emailLinkOrigin()}/pulls`;

  for (const store of due) {
    const today = todayIn(store.timezone, now);
    const day = dayToDbDate(today);
    const recipients = await db.user.findMany({
      where: {
        storeId: store.id,
        ...gettingPullTexts(),
        textMessages: { none: { day } },
      },
      select: {
        id: true,
        name: true,
        phone: true,
        textMessages: { where: { kind: "PULL_TEXT", status: "SENT" }, select: { id: true }, take: 1 },
      },
      orderBy: { createdAt: "asc" },
    });
    if (recipients.length === 0) continue;

    const counts = await countPullBuckets(store.id, today);
    // Overdue items alone don't send a text. Nothing recorded, so a later run today still can.
    if (counts.today === 0) continue;
    const names = await listTodayPullNames(store.id, today, 3);
    const greeting = greetingFor(hourIn(store.timezone, now));
    run.stores += 1;

    for (const person of recipients) {
      const { text, segments } = pullTextMessage({
        greeting,
        personName: person.name,
        storeName: store.name,
        todayCount: counts.today,
        names,
        overdueCount: counts.previous,
        link,
        firstText: person.textMessages.length === 0,
      });
      const reservation = await reserveText(
        { storeId: store.id, userId: person.id, kind: "PULL_TEXT", day, segments },
        now,
      );
      if (reservation.status !== "reserved") {
        if (reservation.status === "limit") run.skipped += 1;
        continue;
      }
      const status = await sendReservedText(reservation.id, person.phone, text);
      if (status === "SENT") run.sent += 1;
      else if (status === "OPTED_OUT") run.optedOut += 1;
      else run.failed += 1;
    }
  }
  if (run.skipped > 0) console.warn(`[sms] monthly limit reached; ${run.skipped} texts skipped`);
  return run;
}

export type LastText = { status: TextMessageStatus; day: Date; createdAt: Date };

export type PullTextMember = {
  id: string;
  name: string;
  role: Role;
  on: boolean;
  last: LastText | null;
};

export type PullTextSettings = {
  minute: number | null;
  members: PullTextMember[];
  sentThisMonth: number;
  limitReached: boolean;
};

function lastText(row?: Omit<LastText, "day"> & { day: Date | null }): LastText | null {
  return row?.day ? { ...row, day: row.day } : null;
}

/** For the manager's part of the Settings page. */
export async function getPullTextSettings(storeId: string, now: Date = new Date()): Promise<PullTextSettings> {
  const [store, users, storeSent, allSegments] = await Promise.all([
    db.store.findUniqueOrThrow({ where: { id: storeId }, select: { pullTextMinute: true } }),
    db.user.findMany({
      where: { storeId, status: "ACTIVE", role: { in: RECEIVING_ROLES } },
      select: {
        id: true,
        name: true,
        role: true,
        pullTexts: true,
        phone: true,
        verifiedPhone: true,
        textMessages: {
          where: { kind: "PULL_TEXT", day: { not: null } },
          select: { status: true, day: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: [{ name: "asc" }, { username: "asc" }],
    }),
    db.textMessage.count({
      where: { storeId, kind: "PULL_TEXT", createdAt: { gte: monthStart(now) }, status: "SENT" },
    }),
    segmentsThisMonth(now),
  ]);
  return {
    minute: store.pullTextMinute,
    members: users.map((user) => ({
      id: user.id,
      name: user.name,
      role: user.role,
      on: user.pullTexts && user.verifiedPhone === user.phone,
      last: lastText(user.textMessages[0]),
    })),
    sentThisMonth: storeSent,
    limitReached: allSegments >= MONTHLY_SEGMENT_LIMIT,
  };
}

type StoreActor = { storeId: string };

export async function setPullTextTime(actor: StoreActor, minute: number | null): Promise<void> {
  await db.store.update({ where: { id: actor.storeId }, data: { pullTextMinute: minute } });
}

/** Turns off someone's daily text. Only the person can turn it on (`pull-text-opt-in.ts`). */
export async function turnOffMemberPullTexts(
  actor: StoreActor,
  userId: string,
): Promise<{ name: string }> {
  const member = await db.user.findFirst({
    where: { id: userId, storeId: actor.storeId },
    select: { id: true, name: true },
  });
  if (!member) throw new AppError("NOT_FOUND", "We couldn't find this person.");
  await db.user.update({ where: { id: member.id }, data: { pullTexts: false } });
  return { name: member.name };
}
