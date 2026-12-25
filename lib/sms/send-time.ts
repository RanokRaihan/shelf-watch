import { SEND_WINDOW_MINUTES } from "@/lib/sms/sms-config";

/** Minutes after midnight in the timezone, 0 to 1439. */
export function localMinuteIn(timezone: string, now: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return value("hour") * 60 + value("minute");
}

/** From the set minute until the window ends, never past local midnight. */
export function isSendDue(sendMinute: number, localMinute: number): boolean {
  return localMinute >= sendMinute && localMinute < sendMinute + SEND_WINDOW_MINUTES;
}

/** The first moment of the UTC month of `now`; the monthly cap counts from here. */
export function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
