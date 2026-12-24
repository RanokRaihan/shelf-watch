import "server-only";

import type { Role, TextMessageStatus } from "@/app/generated/prisma/client";
import { can } from "@/lib/auth/permissions";
import { emailLinkOrigin } from "@/lib/core/app-url";
import { AppError } from "@/lib/core/errors";
import { db } from "@/lib/db";
import { countPullBuckets, listTodayPullNames } from "@/lib/pulls/pull-items";
import { dayToDbDate, todayIn } from "@/lib/pulls/pull-dates";
import { pullTextMessage } from "@/lib/sms/pull-text-message";
import { sendSms } from "@/lib/sms/send-sms";
import { isSendDue, localMinuteIn, monthStart } from "@/lib/sms/send-time";
import { MONTHLY_SEGMENT_LIMIT } from "@/lib/sms/sms-config";

// The daily pull text: who gets it, when, and the app-wide monthly cap.

const ALL_ROLES: Role[] = ["MANAGER", "MODERATOR", "ASSOCIATE"];
const RECEIVING_ROLES = ALL_ROLES.filter((role) => can(role, "pullTexts.receive"));
// Serializes cap checks across concurrent runs; any constant works.
const CAP_LOCK_KEY = 7_302_026;
const COUNTED: TextMessageStatus[] = ["PENDING", "SENT"];

export type PullTextRun = { stores: number; sent: number; failed: number; optedOut: number; skipped: number };

async function segmentsThisMonth(now: Date, storeId?: string): Promise<number> {
  const { _sum } = await db.textMessage.aggregate({
    where: { createdAt: { gte: monthStart(now) }, status: { in: COUNTED }, storeId },
    _sum: { segments: true },
  });
  return _sum.segments ?? 0;
}

type Reservation = "reserved" | "limit" | "taken";

// Holds a PENDING row for the person's day if the month has room; the unique key stops a second send.
async function reserve(
  storeId: string,
  userId: string,
  day: Date,
  segments: number,
  now: Date,
): Promise<Reservation> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CAP_LOCK_KEY})`;
    const { _sum } = await tx.textMessage.aggregate({
      where: { createdAt: { gte: monthStart(now) }, status: { in: COUNTED } },
      _sum: { segments: true },
    });
    const overLimit = (_sum.segments ?? 0) + segments > MONTHLY_SEGMENT_LIMIT;
    const { count } = await tx.textMessage.createMany({
      data: {
        storeId,
        userId,
        day,
        status: overLimit ? "SKIPPED_LIMIT" : "PENDING",
        segments: overLimit ? 0 : segments,
      },
      skipDuplicates: true,
    });
    if (count === 0) return "taken";
    return overLimit ? "limit" : "reserved";
  });
}

function errorText(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 500);
}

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
        status: "ACTIVE",
        pullTexts: true,
        role: { in: RECEIVING_ROLES },
        textMessages: { none: { day } },
      },
      select: {
        id: true,
        phone: true,
        textMessages: { where: { status: "SENT" }, select: { id: true }, take: 1 },
      },
      orderBy: { createdAt: "asc" },
    });
    if (recipients.length === 0) continue;

    const counts = await countPullBuckets(store.id, today);
    // Nothing recorded, so a later run today still texts if items are added.
    if (counts.today === 0 && counts.previous === 0) continue;
    const names = counts.today > 0 ? await listTodayPullNames(store.id, today, 3) : [];
    run.stores += 1;

    for (const person of recipients) {
      const { text, segments } = pullTextMessage({
        storeName: store.name,
        todayCount: counts.today,
        names,
        overdueCount: counts.previous,
        link,
        firstText: person.textMessages.length === 0,
      });
      const reservation = await reserve(store.id, person.id, day, segments, now);
      if (reservation !== "reserved") {
        if (reservation === "limit") run.skipped += 1;
        continue;
      }

      const where = { userId_day: { userId: person.id, day } };
      try {
        const result = await sendSms(person.phone, text);
        if (result.status === "SENT") {
          await db.textMessage.update({
            where,
            data: { status: "SENT", twilioSid: result.sid, segments: result.segments },
          });
          run.sent += 1;
        } else {
          await db.textMessage.update({
            where,
            data: { status: "OPTED_OUT", segments: 0, error: result.error },
          });
          run.optedOut += 1;
        }
      } catch (err) {
        console.error("[sms] pull text failed", err);
        await db.textMessage.update({
          where,
          data: { status: "FAILED", segments: 0, error: errorText(err) },
        });
        run.failed += 1;
      }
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

/** For the manager's Settings page. */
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
        textMessages: {
          select: { status: true, day: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: [{ name: "asc" }, { username: "asc" }],
    }),
    db.textMessage.count({
      where: { storeId, createdAt: { gte: monthStart(now) }, status: "SENT" },
    }),
    segmentsThisMonth(now),
  ]);
  return {
    minute: store.pullTextMinute,
    members: users.map((user) => ({
      id: user.id,
      name: user.name,
      role: user.role,
      on: user.pullTexts,
      last: user.textMessages[0] ?? null,
    })),
    sentThisMonth: storeSent,
    limitReached: allSegments >= MONTHLY_SEGMENT_LIMIT,
  };
}

type StoreActor = { storeId: string };

export async function setPullTextTime(actor: StoreActor, minute: number | null): Promise<void> {
  await db.store.update({ where: { id: actor.storeId }, data: { pullTextMinute: minute } });
}

/** Turns the daily text on or off for a manager or moderator of the store. */
export async function setMemberPullTexts(
  actor: StoreActor,
  userId: string,
  on: boolean,
): Promise<{ name: string }> {
  const member = await db.user.findFirst({
    where: { id: userId, storeId: actor.storeId },
    select: { id: true, name: true, role: true, status: true },
  });
  if (!member) throw new AppError("NOT_FOUND", "We couldn't find this person.");
  if (on && (member.status !== "ACTIVE" || !can(member.role, "pullTexts.receive"))) {
    throw new AppError("CONFLICT", "Only active managers and moderators can get texts.");
  }
  await db.user.update({ where: { id: member.id }, data: { pullTexts: on } });
  return { name: member.name };
}
