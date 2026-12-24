"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { setMemberPullTextsAction, setPullTextTimeAction } from "@/actions/pull-texts.action";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
  // Already formatted on the server ("Texted today at 7:30 AM").
  status: string;
};

type TimeOption = { value: string; label: string };

function MemberToggle({ row }: { row: PullTextRow }) {
  const router = useRouter();
  const [checked, setChecked] = useState(row.on);
  const [isPending, startTransition] = useTransition();
  const id = `pull-text-${row.id}`;

  function onChange(next: boolean) {
    setChecked(next);
    startTransition(async () => {
      const result = await setMemberPullTextsAction({ userId: row.id, on: next });
      // No result: manager access ran out and the action redirected.
      if (!result) return;
      if (!result.ok) {
        setChecked(!next);
        toast.error(result.error.message);
      } else {
        toast.success(result.message);
      }
      router.refresh();
    });
  }

  return (
    <li>
      <Label htmlFor={id} className="flex min-h-14 cursor-pointer items-center gap-3 py-2 font-normal">
        <Checkbox
          id={id}
          checked={checked}
          disabled={isPending}
          onCheckedChange={(value) => onChange(value === true)}
          className="size-5"
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-base font-medium">
            {row.name} <span className="font-normal text-muted-foreground">· {row.role}</span>
          </span>
          <span className="text-sm text-muted-foreground">{row.status}</span>
        </span>
      </Label>
    </li>
  );
}

// The daily pull text card: the store's send time and who gets it. Only managers see it.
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
      } else {
        toast.success(result.message);
      }
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Daily pull text</CardTitle>
        <CardDescription>
          One text a day with how many items to pull today, the first few names and any overdue
          items. It&apos;s only sent on days with something to pull.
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
            Managers and moderators only. Replying STOP stops their texts.
          </p>
          <ul className="mt-1 divide-y">
            {rows.map((row) => (
              <MemberToggle key={`${row.id}-${row.on}`} row={row} />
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
