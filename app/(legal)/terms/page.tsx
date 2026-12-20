import type { Metadata } from "next";

import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Terms and Conditions | ShelfWatch",
};

export default function TermsPage() {
  return <LegalPage document="terms" />;
}
