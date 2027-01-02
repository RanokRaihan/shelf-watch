import { Suspense } from "react";

import { APP_CONTAINER } from "@/components/layout/app-main";
import { SectionErrorBoundary } from "@/components/layout/section-error";
import { LockButton } from "@/components/manage/lock-button";
import { ManageTabs } from "@/components/manage/manage-tabs";
import { countPendingEditRequests } from "@/lib/products/edit-requests";
import { countPendingMembers } from "@/lib/store/members";
import { countPinResets } from "@/lib/store/pin-resets";
import { getSession, hasManagerAccess } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

// Tabs with waiting counts on Members (join requests, PIN resets) and Products (product fixes), and Lock.
// Doesn't guard (pages guard themselves), but shows nothing without manager access.
async function ManageNavContent() {
  const auth = await getSession();
  if (!auth || !hasManagerAccess(auth)) return null;
  const [members, pinResets, requests] = await Promise.all([
    countPendingMembers(auth.user.storeId),
    countPinResets(auth.user.storeId),
    countPendingEditRequests(auth.user.storeId),
  ]);
  return (
    <>
      <ManageTabs badges={{ "/manage/members": members + pinResets, "/manage/products": requests }} />
      <LockButton />
    </>
  );
}

// Second bar under the top bar on the manage pages: tabs on the left, Lock on
// the right. No auth check here; each page calls `requirePermission()`.
export function ManageNav() {
  return (
    <div className="border-b print:hidden">
      <nav aria-label="Manager" className={cn(APP_CONTAINER, "flex min-h-12 items-center gap-2 sm:gap-4")}>
        {/* Reads cookies, and usePathname suspends under a dynamic segment (cacheComponents). */}
        <SectionErrorBoundary label="The manager tabs">
          <Suspense
            fallback={
              <div aria-hidden="true" className="h-6 w-64 animate-pulse rounded-md bg-muted" />
            }
          >
            <ManageNavContent />
          </Suspense>
        </SectionErrorBoundary>
      </nav>
    </div>
  );
}
