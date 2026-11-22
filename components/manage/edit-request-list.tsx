"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  approveEditRequestAction,
  dismissEditRequestAction,
} from "@/actions/product-edit.action";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ActionResult } from "@/lib/core/action-result";
import { cn } from "@/lib/utils";

export type EditRequestRow = {
  id: string;
  gtin: string;
  currentName: string;
  proposedName: string | null;
  note: string | null;
  requestedBy: string;
  // Already formatted on the server ("5 min ago").
  requestedAgo: string;
};

const BUTTON_CLASS = "h-11 text-base sm:h-9 sm:text-sm";

function RequestRow({
  request,
  onHide,
}: {
  request: EditRequestRow;
  onHide: (id: string) => void;
}) {
  const router = useRouter();
  const [isApproving, startApprove] = useTransition();
  const [isDismissing, startDismiss] = useTransition();
  const busy = isApproving || isDismissing;

  function run(
    action: (input: { requestId: string }) => Promise<ActionResult<unknown>>,
    start: typeof startApprove,
  ) {
    start(async () => {
      const result = await action({ requestId: request.id });
      // No result: manager access ran out and the action redirected.
      if (!result) return;
      if (result.ok) {
        onHide(request.id);
        toast.success(result.message);
      } else {
        toast.error(result.error.message);
      }
      router.refresh();
    });
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-col gap-1">
        {request.proposedName ? (
          <p className="flex flex-wrap items-center gap-x-2 text-base wrap-break-word">
            <span className="text-muted-foreground line-through">
              {request.currentName}
            </span>
            <ArrowRight
              aria-label="to"
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span className="font-medium">{request.proposedName}</span>
          </p>
        ) : (
          <p className="text-base font-medium wrap-break-word">
            {request.currentName}
          </p>
        )}
        {request.note ? (
          <p className="text-base wrap-break-word">
            &ldquo;{request.note}&rdquo;
          </p>
        ) : null}
        <p className="text-sm text-muted-foreground">
          {request.requestedBy} · {request.requestedAgo}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:flex">
        {request.proposedName ? (
          <Button
            type="button"
            className={BUTTON_CLASS}
            disabled={busy}
            onClick={() => run(approveEditRequestAction, startApprove)}
          >
            {isApproving ? "Approving…" : "Approve"}
          </Button>
        ) : null}
        <Link
          href={`/manage/products/${request.gtin}?request=${request.id}`}
          className={cn(buttonVariants({ variant: "outline" }), BUTTON_CLASS)}
        >
          Edit
        </Link>
        <Button
          type="button"
          variant="ghost"
          className={BUTTON_CLASS}
          disabled={busy}
          onClick={() => run(dismissEditRequestAction, startDismiss)}
        >
          {isDismissing ? "Dismissing…" : "Dismiss"}
        </Button>
      </div>
    </li>
  );
}

// Handled rows disappear at once; `router.refresh()` then updates the list and the tab badge.
export function EditRequestList({ requests }: { requests: EditRequestRow[] }) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const visible = requests.filter((request) => !hidden.has(request.id));

  if (visible.length === 0) {
    return (
      <p className="text-base text-muted-foreground">
        No requests right now. When a colleague taps &ldquo;Suggest a fix&rdquo;
        on a product, it shows up here.
      </p>
    );
  }

  return (
    <Card className="py-0">
      <ul className="divide-y">
        {visible.map((request) => (
          <RequestRow
            key={request.id}
            request={request}
            onHide={(id) => setHidden((prev) => new Set(prev).add(id))}
          />
        ))}
      </ul>
    </Card>
  );
}
