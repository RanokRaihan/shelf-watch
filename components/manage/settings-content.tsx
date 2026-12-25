import { OwnPullTextCard } from "@/components/manage/own-pull-text-card";
import { PullTextSettings, type PullTextRow } from "@/components/manage/pull-text-settings";
import { can } from "@/lib/auth/permissions";
import { requirePermission, type AuthContext } from "@/lib/auth/session";
import { formatDayLabel } from "@/lib/format/calendar-day";
import { roleLabel } from "@/lib/format/role";
import { minuteLabel } from "@/lib/format/time-of-day";
import { dbDateToDay, todayIn } from "@/lib/pulls/pull-dates";
import { getOwnPullTexts, restartHelp } from "@/lib/sms/pull-text-opt-in";
import {
  getPullTextSettings,
  type LastText,
  type PullTextSettings as PullTextSettingsData,
} from "@/lib/sms/pull-texts";
import { MONTHLY_SEGMENT_LIMIT, TIME_STEP_MINUTES } from "@/lib/sms/sms-config";

function timeIn(timezone: string, date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function lastTextLabel(last: LastText | null, timezone: string, today: string): string {
  if (!last) return "Not texted yet";
  const day = dbDateToDay(last.day);
  const when = day === today ? "today" : formatDayLabel(day, "short");
  switch (last.status) {
    case "PENDING":
      return "Sending…";
    case "SENT":
      return day === today ? `Texted today at ${timeIn(timezone, last.createdAt)}` : `Last texted ${when}`;
    case "FAILED":
      return `Couldn't text ${when}`;
    case "SKIPPED_LIMIT":
      return `Skipped ${when}: monthly text limit reached`;
    case "OPTED_OUT":
      return "Replied STOP. Texts start again if they reply START.";
  }
}

const TIME_OPTIONS = [
  { value: "off", label: "Off" },
  ...Array.from({ length: (24 * 60) / TIME_STEP_MINUTES }, (_, i) => {
    const minute = i * TIME_STEP_MINUTES;
    return { value: String(minute), label: minuteLabel(minute) };
  }),
];

// Your own daily text, and for managers the store's. Reads the session, so render it inside Suspense.
export async function SettingsContent() {
  const { user } = await requirePermission("pullTexts.receive", { next: "/manage/settings" });
  const isStoreManager = can(user.role, "store.settings");
  const [own, settings] = await Promise.all([
    getOwnPullTexts(user.id),
    isStoreManager ? getPullTextSettings(user.storeId) : null,
  ]);

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
      <OwnPullTextCard {...own} restartHelp={restartHelp()} />
      {settings ? <StoreTexts settings={settings} user={user} /> : null}
    </>
  );
}

function StoreTexts({
  settings,
  user,
}: {
  settings: PullTextSettingsData;
  user: AuthContext["user"];
}) {
  const today = todayIn(user.store.timezone);

  const rows: PullTextRow[] = settings.members.map((member) => ({
    id: member.id,
    name: member.name,
    role: roleLabel(member.role),
    on: member.on,
    isYou: member.id === user.id,
    status: member.on ? `On · ${lastTextLabel(member.last, user.store.timezone, today)}` : "Off",
  }));

  return (
    <PullTextSettings
      minute={settings.minute}
      timeOptions={TIME_OPTIONS}
      rows={rows}
      sentThisMonth={settings.sentThisMonth}
      limitReached={settings.limitReached}
      monthlyLimit={MONTHLY_SEGMENT_LIMIT}
    />
  );
}

export function SettingsSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <div className="h-9 w-36 animate-pulse rounded-md bg-muted" />
      <div className="flex flex-col gap-4 rounded-xl p-4 ring-1 ring-foreground/10">
        <div className="h-6 w-40 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-full max-w-md animate-pulse rounded-md bg-muted" />
        <div className="h-16 w-full animate-pulse rounded-md bg-muted" />
        <div className="h-12 w-48 animate-pulse rounded-lg bg-muted" />
      </div>
    </div>
  );
}
