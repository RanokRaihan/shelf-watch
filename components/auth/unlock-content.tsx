import Link from "next/link";
import { redirect } from "next/navigation";

import { UnlockPanel } from "@/components/auth/unlock-panel";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getDevice, getSession } from "@/lib/auth/session";

// PIN screen (docs/auth-flow.md 4.4), plus the unknown-device state. Pending
// devices go to /pending. Never links or redirects to `/`: `/` sends trusted
// devices here, and a revoked device must not bounce between the two. Reads
// cookies, so render it inside Suspense (cacheComponents).
export async function UnlockContent() {
  if (await getSession()) redirect("/pulls");

  const device = await getDevice();

  if (device.state === "trusted") {
    return (
      <UnlockPanel
        name={device.user.name}
        storeName={device.store.name}
        isManager={device.isManager}
        resetCode={device.pinResetCode}
      />
    );
  }

  // /pending never sends a pending device back here, so this can't loop.
  if (device.state === "pending") redirect("/pending");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">
          Scan your store&apos;s QR code
        </CardTitle>
        <CardDescription className="text-base">
          This phone isn&apos;t set up for a store. Ask your manager to show
          you the store&apos;s QR code, then scan it with your camera. Already
          a member? Tap Log in on that page.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-base text-muted-foreground">
          Have a password?{" "}
          <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
            Sign in
          </Link>
        </p>
        <p className="text-base text-muted-foreground">
          Starting a new store?{" "}
          <Link href="/register" className="font-medium text-foreground underline underline-offset-4">
            Create one
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

export function UnlockSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col items-center gap-4 rounded-xl bg-card py-8"
    >
      <div className="size-16 animate-pulse rounded-full bg-muted" />
      <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
      <div className="h-5 w-56 animate-pulse rounded-md bg-muted" />
      <div className="flex gap-3 pt-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="size-14 animate-pulse rounded-lg bg-muted" />
        ))}
      </div>
    </div>
  );
}
