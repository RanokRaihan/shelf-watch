"use client";

import { Check, MoreHorizontal, Shield, ShieldCheck, User, UserMinus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import type { Role } from "@/app/generated/prisma/client";
import {
  approveMemberAction,
  cancelRoleChangeAction,
  changeMemberRoleAction,
  rejectMemberAction,
  removeMemberAction,
} from "@/actions/members.action";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ActionResult } from "@/lib/core/action-result";
import { roleLabel, roleNoun } from "@/lib/format/role";
import type { MemberActionSet } from "@/lib/store/members";

type MemberActionsProps = {
  userId: string;
  name: string;
  role: Role;
  isYou: boolean;
  actions: MemberActionSet;
  // A promotion waits for them to add a password.
  isWaiting: boolean;
};

type Confirm = "reject" | "remove" | "cancel" | Role;

type ConfirmCopy = {
  title: string;
  description: string;
  action: string;
  pending: string;
  destructive: boolean;
};

const itemClass = "h-11 gap-3 px-3 text-base";

const roleIcons = { MANAGER: ShieldCheck, MODERATOR: Shield, ASSOCIATE: User } as const;

function roleCopy(name: string, from: Role, to: Role, isYou: boolean): ConfirmCopy {
  const becomes = `${isYou ? "You become" : "They become"} ${roleNoun(to)}`;
  const saving = { pending: "Saving…" };
  if (from === "MANAGER") {
    const loses =
      to === "MODERATOR"
        ? "can't change roles, remove people or share the join link anymore"
        : "can't open the manage area anymore";
    return {
      ...saving,
      title: isYou ? "Step down as manager?" : `Remove ${name} as manager?`,
      description: isYou
        ? `${becomes} and ${loses}. Only another manager can undo this.`
        : `${becomes} and ${loses}. They stay on the team.`,
      action: isYou ? "Step down" : "Remove as manager",
      destructive: true,
    };
  }
  if (to === "ASSOCIATE") {
    return {
      ...saving,
      title: `Remove ${name} as moderator?`,
      description: `${becomes} and can't open the manage area anymore. They stay on the team.`,
      action: "Remove as moderator",
      destructive: true,
    };
  }
  return {
    ...saving,
    title: `Make ${name} ${roleNoun(to)}?`,
    description:
      to === "MANAGER"
        ? "They can do everything you can, including removing people and changing anyone's role, yours too."
        : "They can approve people and PIN resets, edit products and see the team's contact details.",
    action: `Make ${roleLabel(to).toLowerCase()}`,
    destructive: false,
  };
}

function confirmCopy(confirm: Confirm, name: string, role: Role, isYou: boolean): ConfirmCopy {
  switch (confirm) {
    case "reject":
      return {
        title: `Reject ${name}'s request?`,
        description:
          "Their join request is deleted. If it was a mistake, they can scan the store QR code and ask again.",
        action: "Reject",
        pending: "Rejecting…",
        destructive: true,
      };
    case "remove":
      return {
        title: `Remove ${name}?`,
        description:
          "They're signed out right away and their phones stop working with ShelfWatch. Their past scans stay.",
        action: "Remove",
        pending: "Removing…",
        destructive: true,
      };
    case "cancel":
      return {
        title: `Cancel ${name}'s promotion?`,
        description: `They haven't added a password yet, so they stay ${roleNoun(role)}.`,
        action: "Cancel promotion",
        pending: "Cancelling…",
        destructive: true,
      };
    default:
      return roleCopy(name, role, confirm, isYou);
  }
}

// The ⋯ menu on the detail page. Everything but Approve confirms first.
// Hiding an item is only for looks: the server checks it again.
export function MemberActions({
  userId,
  name,
  role,
  isYou,
  actions,
  isWaiting,
}: MemberActionsProps) {
  const router = useRouter();
  // `confirm` is kept after closing so the dialog text stays during the close animation.
  const [confirm, setConfirm] = useState<Confirm>("remove");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isApproving, startApprove] = useTransition();
  const [isConfirming, startConfirm] = useTransition();
  const busy = isApproving || isConfirming;

  // Shared result handling. No result: manager access ran out and the action
  // redirected to the password screen.
  function finish(
    result: ActionResult<{ name: string }> | undefined,
    leaveTo?: string,
  ) {
    if (!result) return false;
    if (!result.ok) {
      toast.error(result.error.message);
      // Someone else may have handled it already; show the current state.
      router.refresh();
      return false;
    }
    toast.success(result.message);
    if (leaveTo) router.replace(leaveTo);
    else router.refresh();
    return true;
  }

  function onApprove() {
    startApprove(async () => {
      finish(await approveMemberAction({ userId }));
    });
  }

  function onConfirm() {
    startConfirm(async () => {
      let result: ActionResult<{ name: string }> | undefined;
      let leaveTo: string | undefined;
      if (confirm === "reject") {
        result = await rejectMemberAction({ userId });
        // A rejected user no longer exists, so the detail page has to go.
        leaveTo = "/manage/members";
      } else if (confirm === "remove") {
        result = await removeMemberAction({ userId });
      } else if (confirm === "cancel") {
        result = await cancelRoleChangeAction({ userId });
      } else {
        result = await changeMemberRoleAction({ userId, role: confirm });
        if (isYou && confirm === "ASSOCIATE") leaveTo = "/pulls";
      }
      if (finish(result, leaveTo)) setDialogOpen(false);
    });
  }

  const [copy, setCopy] = useState(() => confirmCopy("remove", name, role, isYou));

  function openConfirm(next: Confirm) {
    setConfirm(next);
    // Fixed here, so a refresh with the new role doesn't change the text while the dialog closes.
    setCopy(confirmCopy(next, name, role, isYou));
    setDialogOpen(true);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              className="size-11 shrink-0"
              aria-label={`Actions for ${name}`}
              disabled={busy}
            />
          }
        >
          <MoreHorizontal aria-hidden="true" className="size-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {actions.canApprove ? (
            <>
              <DropdownMenuItem
                className={itemClass}
                disabled={busy}
                // Stay open so "Approving…" shows until the result.
                closeOnClick={false}
                onClick={onApprove}
              >
                <Check aria-hidden="true" className="size-5" />
                {isApproving ? "Approving…" : "Approve"}
              </DropdownMenuItem>
              <DropdownMenuItem
                className={itemClass}
                variant="destructive"
                disabled={busy}
                onClick={() => openConfirm("reject")}
              >
                <X aria-hidden="true" className="size-5" />
                Reject
              </DropdownMenuItem>
            </>
          ) : null}
          {isWaiting && actions.roles.length > 0 ? (
            <DropdownMenuItem
              className={itemClass}
              disabled={busy}
              onClick={() => openConfirm("cancel")}
            >
              <X aria-hidden="true" className="size-5" />
              Cancel promotion
            </DropdownMenuItem>
          ) : (
            actions.roles.map((to) => {
              const Icon = roleIcons[to];
              return (
                <DropdownMenuItem
                  key={to}
                  className={itemClass}
                  disabled={busy}
                  onClick={() => openConfirm(to)}
                >
                  <Icon aria-hidden="true" className="size-5" />
                  {isYou ? "Become" : "Make"} {roleLabel(to).toLowerCase()}
                </DropdownMenuItem>
              );
            })
          )}
          {actions.canRemove ? (
            <DropdownMenuItem
              className={itemClass}
              variant="destructive"
              disabled={busy}
              onClick={() => openConfirm("remove")}
            >
              <UserMinus aria-hidden="true" className="size-5" />
              Remove
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={dialogOpen}
        onOpenChange={(next) => !isConfirming && setDialogOpen(next)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg">
              {copy.title}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              {copy.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              className="h-12 text-base"
              disabled={isConfirming}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant={copy.destructive ? "destructive" : "default"}
              className="h-12 text-base"
              disabled={isConfirming}
              onClick={onConfirm}
            >
              {isConfirming ? copy.pending : copy.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
