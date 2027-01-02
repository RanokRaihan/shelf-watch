"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import { forgetDeviceAction } from "@/actions/forget-device.action";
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

type ForgetPhoneDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function ForgetPhoneDialog({ open, onOpenChange }: ForgetPhoneDialogProps) {
  const [isPending, startTransition] = useTransition();

  function onConfirm() {
    startTransition(async () => {
      const result = await forgetDeviceAction();
      // No result: the action redirected to /unlock.
      if (result && !result.ok) toast.error(result.error.message);
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg">Forget this phone?</AlertDialogTitle>
          <AlertDialogDescription className="text-base">
            You&apos;ll be signed out and your PIN won&apos;t work on this phone. To use it again,
            scan your store&apos;s QR code and log in with your username and PIN. If you have a
            password, you can sign in with that instead.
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
            onClick={onConfirm}
          >
            {isPending ? "Forgetting…" : "Forget phone"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
