"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const MIN_HIDDEN_MS = 5_000;

// Re-runs the server render when the app comes back from the background (docs/auth-flow.md 3).
export function RefreshOnVisible() {
  const router = useRouter();

  useEffect(() => {
    let hiddenAt: number | null = null;
    function onVisibility() {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= MIN_HIDDEN_MS) router.refresh();
      hiddenAt = null;
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [router]);

  return null;
}
