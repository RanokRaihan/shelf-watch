import type { Metadata } from "next";
import { Suspense } from "react";

import { RoleSetupContent, RoleSetupSkeleton } from "@/components/auth/role-setup-content";
import { AppMain } from "@/components/layout/app-main";

export const metadata: Metadata = {
  title: "Set up your new role | ShelfWatch",
};

export default function RoleSetupPage() {
  return (
    // Guarded by `requireRoleSetup()`; reads cookies, so it sits behind Suspense (cacheComponents).
    <AppMain>
      <Suspense fallback={<RoleSetupSkeleton />}>
        <RoleSetupContent />
      </Suspense>
    </AppMain>
  );
}
