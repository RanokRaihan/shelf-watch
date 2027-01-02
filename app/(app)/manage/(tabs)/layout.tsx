import { Suspense } from "react";

import { AppMain } from "@/components/layout/app-main";
import { SectionErrorBoundary } from "@/components/layout/section-error";
import { EmailVerificationCard } from "@/components/manage/email-verification-card";
import { ManageNav } from "@/components/manage/manage-nav";

// Manager pages with the tab bar (`/manage`, `/manage/members`). Not
// `/manage/login`. Auth is checked in each page, not here.
export default function ManageTabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ManageNav />
      <AppMain>
        <SectionErrorBoundary label="The email check">
          <Suspense fallback={null}>
            <EmailVerificationCard />
          </Suspense>
        </SectionErrorBoundary>
        {children}
      </AppMain>
    </>
  );
}
