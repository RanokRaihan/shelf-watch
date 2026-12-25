"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { setPullTextTimeAction, turnOffMemberPullTextsAction } from "@/actions/pull-texts.action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type PullTextRow = {
  id: string;
  name: string;
  role: string;
  on: boolean;
  isYou: boolean;
  // Already formatted on the server ("On · Texted today at 7:30 AM").
  status: string;
};

type TimeOption = { value: string; label: string };

function MemberRow({ row }: { row: PullTextRow }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function turnOff() {
    startTransition(async () => {
      const result = await turnOffMemberPullTextsAction({ userId: row.id });
      // No result: manager access ran out and the action redirected.
      if (!result) return;
      if (result.ok) {
        toast.success(result.message);
      } else {
        toast.error(result.error.message);
        router.refresh();
      }
    });
  }

  return (
    <li className="flex min-h-14 items-center justify-between gap-3 py-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-base font-medium wrap-anywhere">
          {row.name}{" "}
          <span className="font-normal text-muted-foreground">
            · {row.role}
            {row.isYou ? " · You" : ""}
          </span>
        </span>
        <span className="text-sm text-muted-foreground">{row.status}</span>
      </div>
      {row.on && !row.isYou ? (
        <Button
          type="button"
          variant="outline"
          className="h-12 shrink-0 text-base"
          disabled={isPending}
          aria-label={`Turn off texts for ${row.name}`}
          onClick={turnOff}
        >
          {isPending ? "Turning off…" : "Turn off"}
        </Button>
      ) : null}
    </li>
  );
}

// The store's send time and who gets the text. Only managers see it.
export function PullTextSettings({
  minute,
  timeOptions,
  rows,
  sentThisMonth,
  limitReached,
  monthlyLimit,
}: {
  minute: number | null;
  timeOptions: TimeOption[];
  rows: PullTextRow[];
  sentThisMonth: number;
  limitReached: boolean;
  monthlyLimit: number;
}) {
  const router = useRouter();
  const [value, setValue] = useState(minute === null ? "off" : String(minute));
  const [isPending, startTransition] = useTransition();

  function onTimeChange(next: string | null) {
    if (!next || next === value) return;
    const previous = value;
    setValue(next);
    startTransition(async () => {
      const result = await setPullTextTimeAction({ minute: next === "off" ? null : Number(next) });
      if (!result) return;
      if (!result.ok) {
        setValue(previous);
        toast.error(result.error.message);
        router.refresh();
      } else {
        toast.success(result.message);
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h2>Store texts</h2>
        </CardTitle>
        <CardDescription>
          One text a day with how many items to pull today, the first few names and any overdue
          items. It&apos;s only sent on days with something due that day.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor="pull-text-time">Send at (store time)</Label>
          <Select items={timeOptions} value={value} onValueChange={onTimeChange} disabled={isPending}>
            <SelectTrigger
              id="pull-text-time"
              className="w-full px-3 text-base data-[size=default]:h-12 sm:w-56"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {timeOptions.map((option) => (
                <SelectItem key={option.value} value={option.value} className="min-h-10 text-base">
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1">
          <h3 className="text-base font-semibold">Who gets it</h3>
          <p className="text-sm text-muted-foreground">
            Managers and moderators turn on their own texts here in Settings. You can only turn them off.
          </p>
          <ul className="mt-1 divide-y">
            {rows.map((row) => (
              <MemberRow key={row.id} row={row} />
            ))}
          </ul>
        </div>

        {limitReached ? (
          <p className="text-sm font-medium text-destructive">
            Texts are paused until next month: the app&apos;s limit of {monthlyLimit} texts a month
            was reached.
          </p>
        ) : null}
        <p className="text-sm text-muted-foreground">
          {sentThisMonth} {sentThisMonth === 1 ? "text" : "texts"} sent from this store this month.
        </p>
      </CardContent>
    </Card>
  );
}
