import { Suspense } from "react";

import { AppMain } from "@/components/layout/app-main";
import { EmailVerificationCard } from "@/components/manage/email-verification-card";
import { ManageNav } from "@/components/manage/manage-nav";

// Manager pages with the tab bar (`/manage`, `/manage/members`). Not
// `/manage/login`. Auth is checked in each page, not here.
export default function ManageTabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ManageNav />
      <AppMain>
        <Suspense fallback={null}>
          <EmailVerificationCard />
        </Suspense>
        {children}
      </AppMain>
    </>
  );
}
