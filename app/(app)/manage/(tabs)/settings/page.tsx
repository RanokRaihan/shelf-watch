import type { Metadata } from "next";
import { Suspense } from "react";

import { SettingsContent, SettingsSkeleton } from "@/components/manage/settings-content";

export const metadata: Metadata = {
  title: "Settings | ShelfWatch",
};

export default function SettingsPage() {
  return (
    // Guarded by `requirePermission()`; reads cookies, so it sits behind Suspense (cacheComponents).
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}
