"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";

import { approvePinResetAction, rejectPinResetAction } from "@/actions/members.action";
import { MemberAvatar, memberHref, ROW_CLASS, ROW_LINK_CLASS } from "@/components/manage/member-row";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { RESET_CODE_LENGTH } from "@/lib/validations/pin-reset.validation";

export type PinResetRow = {
  userId: string;
  name: string;
  username: string;
  isNewPhone: boolean;
  // Already formatted on the server ("5 min ago").
  requestedAgo: string;
};

const BUTTON_CLASS = "h-11 text-base sm:h-9 sm:text-sm";

function ApproveDialog({
  request,
  open,
  onOpenChange,
}: {
  request: PinResetRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inputId = `reset-code-${request.userId}`;

  function change(next: boolean) {
    if (isPending) return;
    if (!next) {
      setCode("");
      setError(null);
    }
    onOpenChange(next);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (isPending) return;
    startTransition(async () => {
      const result = await approvePinResetAction({ userId: request.userId, code });
      // No result: manager access ran out and the action redirected.
      if (!result) return;
      if (!result.ok) {
        const codeError = result.error.fieldErrors?.code?.[0];
        if (codeError) {
          setError(codeError);
          return;
        }
        toast.error(result.error.message);
      } else {
        toast.success(result.message);
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={change}>
      <AlertDialogContent>
        <form method="post" noValidate className="contents" onSubmit={onSubmit}>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg">Reset {request.name}&apos;s PIN?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              Ask {request.name} to show you their phone, and type the code on it.{" "}
              {request.isNewPhone
                ? "This phone becomes their only one; their other phones stop working."
                : "They're signed out and unlock with their new PIN."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Field data-invalid={!!error}>
            <FieldLabel htmlFor={inputId}>Code on their phone</FieldLabel>
            <Input
              id={inputId}
              name="code"
              inputMode="numeric"
              autoComplete="off"
              maxLength={RESET_CODE_LENGTH}
              value={code}
              readOnly={isPending}
              aria-invalid={!!error}
              className="h-12 px-3 text-base tabular-nums md:text-base"
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, ""));
                setError(null);
              }}
            />
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-12 text-base" disabled={isPending}>
              Cancel
            </AlertDialogCancel>
            <Button type="submit" className="h-12 text-base" disabled={isPending}>
              {isPending ? "Approving…" : "Approve"}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function RejectDialog({
  request,
  open,
  onOpenChange,
}: {
  request: PinResetRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function onReject() {
    startTransition(async () => {
      const result = await rejectPinResetAction({ userId: request.userId });
      if (!result) return;
      if (result.ok) toast.success(result.message);
      else toast.error(result.error.message);
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg">Reject {request.name}&apos;s PIN reset?</AlertDialogTitle>
          <AlertDialogDescription className="text-base">
            Nothing changes: their old PIN keeps working. They can ask again.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-12 text-base" disabled={isPending}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="h-12 text-base"
            disabled={isPending}
            onClick={onReject}
          >
            {isPending ? "Rejecting…" : "Reject"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function PinResetItem({ request }: { request: PinResetRow }) {
  const [dialog, setDialog] = useState<"approve" | "reject" | null>(null);

  return (
    <li className={cn(ROW_CLASS, "flex min-h-12 flex-wrap items-center gap-3 px-4 py-3")}>
      <MemberAvatar name={request.name} className="bg-background" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2">
          <Link
            href={memberHref(request.userId)}
            className={cn(ROW_LINK_CLASS, "truncate text-base font-medium")}
          >
            {request.name}
          </Link>
          {request.isNewPhone ? (
            <span className="inline-flex h-6 shrink-0 items-center rounded-md bg-primary/10 px-2 text-xs font-medium text-primary">
              New phone
            </span>
          ) : null}
        </div>
        <p className="truncate text-sm text-muted-foreground">
          @{request.username} · {request.requestedAgo}
        </p>
      </div>
      <div className="relative z-10 grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
        <Button type="button" className={BUTTON_CLASS} onClick={() => setDialog("approve")}>
          Approve
        </Button>
        <Button
          type="button"
          variant="outline"
          className={BUTTON_CLASS}
          onClick={() => setDialog("reject")}
        >
          Reject
        </Button>
      </div>
      <ApproveDialog
        request={request}
        open={dialog === "approve"}
        onOpenChange={(open) => setDialog(open ? "approve" : null)}
      />
      <RejectDialog
        request={request}
        open={dialog === "reject"}
        onOpenChange={(open) => setDialog(open ? "reject" : null)}
      />
    </li>
  );
}

// Colleagues who forgot their PIN and wait for a manager. Renders nothing when there are none.
export function PinResets({ requests }: { requests: PinResetRow[] }) {
  if (requests.length === 0) return null;

  return (
    <section aria-labelledby="members-pin-resets" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 id="members-pin-resets" className="text-lg font-semibold">
          PIN resets{" "}
          <span className="font-normal text-muted-foreground">({requests.length})</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          They forgot their PIN and chose a new one. Approve it with the code on their phone.
        </p>
      </div>
      <Card className="bg-primary/5 py-0 ring-primary/30">
        <ul className="divide-y divide-primary/15">
          {requests.map((request) => (
            <PinResetItem key={request.userId} request={request} />
          ))}
        </ul>
      </Card>
    </section>
  );
}
