import { connection } from "next/server";
import type { ReactNode } from "react";

import { EntryRedirect } from "@/components/auth/entry-redirect";
import { getEntryRoute } from "@/lib/auth/session";

// One sweep of the splash's scan line (`--animate-scan-sweep`), so it never just flashes.
const MIN_SPLASH_MS = 600;

// Reads cookies, so render it inside Suspense (cacheComponents).
export async function EntryGate({ children }: { children: ReactNode }) {
  await connection();
  const splashDone = new Promise<void>((resolve) => {
    setTimeout(resolve, MIN_SPLASH_MS);
  });

  const route = await getEntryRoute();
  if (route) return <EntryRedirect to={route} ready={splashDone} />;

  await splashDone;
  return children;
}
