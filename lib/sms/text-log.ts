import "server-only";

import type { TextMessageKind, TextMessageStatus } from "@/app/generated/prisma/client";
import { logError } from "@/lib/core/log";
import { db } from "@/lib/db";
import { sendSms } from "@/lib/sms/send-sms";
import { monthStart } from "@/lib/sms/send-time";
import { MONTHLY_CODE_SEGMENT_LIMIT, MONTHLY_SEGMENT_LIMIT } from "@/lib/sms/sms-config";

// Every text goes through here: reserve a `TextMessage` row under the monthly cap, then send it.

// Serializes cap checks across concurrent requests; any constant works.
const CAP_LOCK_KEY = 7_302_026;
const COUNTED: TextMessageStatus[] = ["PENDING", "SENT"];

type NewText = {
  storeId: string;
  userId: string;
  kind: TextMessageKind;
  day: Date | null;
  segments: number;
};

export type Reservation = { status: "reserved"; id: string } | { status: "limit" | "taken" };

/** Twilio segments used this month by the whole app. */
export async function segmentsThisMonth(now: Date): Promise<number> {
  const { _sum } = await db.textMessage.aggregate({
    where: { createdAt: { gte: monthStart(now) }, status: { in: COUNTED } },
    _sum: { segments: true },
  });
  return _sum.segments ?? 0;
}

/** Holds a PENDING row if the month has room; codes also have their own smaller share. "taken" means this person already has a text for that day. */
export async function reserveText(text: NewText, now: Date): Promise<Reservation> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CAP_LOCK_KEY})`;
    const used = async (kind?: TextMessageKind) => {
      const { _sum } = await tx.textMessage.aggregate({
        where: { kind, createdAt: { gte: monthStart(now) }, status: { in: COUNTED } },
        _sum: { segments: true },
      });
      return _sum.segments ?? 0;
    };
    const overLimit =
      (await used()) + text.segments > MONTHLY_SEGMENT_LIMIT ||
      (text.kind === "PHONE_CODE" &&
        (await used("PHONE_CODE")) + text.segments > MONTHLY_CODE_SEGMENT_LIMIT);
    const [row] = await tx.textMessage.createManyAndReturn({
      data: {
        ...text,
        status: overLimit ? "SKIPPED_LIMIT" : "PENDING",
        segments: overLimit ? 0 : text.segments,
      },
      skipDuplicates: true,
      select: { id: true },
    });
    if (!row) return { status: "taken" };
    return overLimit ? { status: "limit" } : { status: "reserved", id: row.id };
  });
}

function errorText(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 500);
}

/** Sends a reserved text and records how it went. */
export async function sendReservedText(
  id: string,
  phone: string,
  body: string,
): Promise<"SENT" | "OPTED_OUT" | "FAILED"> {
  const where = { id };
  try {
    const result = await sendSms(phone, body);
    await db.textMessage.update({
      where,
      data:
        result.status === "SENT"
          ? { status: "SENT", twilioSid: result.sid, segments: result.segments }
          : { status: "OPTED_OUT", segments: 0, error: result.error },
    });
    return result.status;
  } catch (err) {
    logError("[sms] text failed", err);
    await db.textMessage.update({
      where,
      data: { status: "FAILED", segments: 0, error: errorText(err) },
    });
    return "FAILED";
  }
}
