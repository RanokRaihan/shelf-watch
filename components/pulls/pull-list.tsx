"use client";

import { useState } from "react";
import { toast } from "sonner";

import {
  deletePullItemAction,
  markPullItemAction,
  undoPullItemAction,
} from "@/actions/pulls.action";
import { PullItemCard, type PullItemCardData } from "@/components/pulls/pull-item-card";
import type { ActionResult } from "@/lib/core/action-result";

const OFFLINE_MESSAGE = "Couldn't save. Check your connection.";

type PullListProps = {
  items: PullItemCardData[];
  actionable: boolean;
  empty: React.ReactNode;
};

// Handled items hide right away; the action's refresh() then drops them from `items`.
export function PullList({ items, actionable, empty }: PullListProps) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());

  function setHiddenId(id: string, hide: boolean) {
    setHidden((current) => {
      const next = new Set(current);
      if (hide) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function undo(id: string) {
    let result;
    try {
      result = await undoPullItemAction({ id });
    } catch {
      toast.error(OFFLINE_MESSAGE);
      return;
    }
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setHiddenId(id, false);
    toast.success(result.message);
  }

  async function handle(item: PullItemCardData, action: () => Promise<ActionResult<null>>) {
    setHiddenId(item.id, true);
    let result;
    try {
      result = await action();
    } catch {
      setHiddenId(item.id, false);
      toast.error(OFFLINE_MESSAGE);
      return;
    }
    if (!result.ok) {
      setHiddenId(item.id, false);
      toast.error(result.error.message);
      return;
    }
    toast.success(result.message, {
      description: item.name,
      action: { label: "Undo", onClick: () => void undo(item.id) },
    });
  }

  const visible = items.filter((item) => !hidden.has(item.id));
  if (visible.length === 0) return empty;

  return (
    <ul className="flex flex-col gap-3">
      {visible.map((item) => (
        <li key={item.id}>
          <PullItemCard
            item={item}
            onMark={
              actionable
                ? (mark) => void handle(item, () => markPullItemAction({ id: item.id, ...mark }))
                : undefined
            }
            onDelete={() => void handle(item, () => deletePullItemAction({ id: item.id }))}
          />
        </li>
      ))}
    </ul>
  );
}
