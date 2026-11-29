import { Suspense } from "react";

import { APP_CONTAINER } from "@/components/layout/app-main";
import { LockButton } from "@/components/manage/lock-button";
import { ManageTabLinks, ManageTabs } from "@/components/manage/manage-tabs";
import { countPendingEditRequests } from "@/lib/products/edit-requests";
import { countPendingMembers } from "@/lib/store/members";
import { getSession, hasManagerAccess } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

// Tabs with waiting counts on Members (join requests) and Products (product fixes). Reads the session
// without guarding (pages guard themselves); no count without manager access.
async function ManageTabsWithBadges() {
  const auth = await getSession();
  if (!auth || !hasManagerAccess(auth)) return <ManageTabs />;
  const [members, requests] = await Promise.all([
    countPendingMembers(auth.user.storeId),
    countPendingEditRequests(auth.user.storeId),
  ]);
  return <ManageTabs badges={{ "/manage/members": members, "/manage/products": requests }} />;
}

// Second bar under the top bar on manager pages: tabs on the left, Lock on
// the right. No auth check here; each page calls `requireManager()`.
export function ManageNav() {
  return (
    <div className="border-b print:hidden">
      <nav aria-label="Manager" className={cn(APP_CONTAINER, "flex items-center gap-4")}>
        {/* Reads cookies, and usePathname suspends under a dynamic segment (cacheComponents). */}
        <Suspense fallback={<ManageTabLinks pathname={null} />}>
          <ManageTabsWithBadges />
        </Suspense>
        <LockButton />
      </nav>
    </div>
  );
}
