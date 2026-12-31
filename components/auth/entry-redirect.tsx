"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import type { EntryRoute } from "@/lib/auth/session";

// Not `redirect()`: that blanks the page while the next one loads, and the splash should stay.
export function EntryRedirect({
  to,
  ready,
}: {
  to: EntryRoute;
  ready: Promise<void>;
}) {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    router.prefetch(to);
    const go = () => {
      if (!cancelled) router.replace(to);
    };
    ready.then(go, go);
    return () => {
      cancelled = true;
    };
  }, [router, to, ready]);

  return null;
}
