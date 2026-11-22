"use client";

import { AppMain } from "@/components/layout/app-main";
import { ErrorState } from "@/components/layout/error-state";

// Renders under the (app) layout, so the top bar stays and the user can navigate away.
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <AppMain>
      <ErrorState error={error} retry={retry} />
    </AppMain>
  );
}
