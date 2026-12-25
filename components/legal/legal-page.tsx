import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import Markdown, { type Components } from "react-markdown";

import { PrintButton } from "@/components/legal/print-button";
import { ModeToggle } from "@/components/mode-toggle";

const components: Components = {
  h1: ({ children }) => (
    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{children}</h1>
  ),
  h2: ({ children }) => <h2 className="mt-6 text-xl font-bold print:break-after-avoid">{children}</h2>,
  p: ({ children }) => <p className="text-muted-foreground">{children}</p>,
  ul: ({ children }) => (
    <ul className="flex list-disc flex-col gap-2 pl-5 text-muted-foreground">{children}</ul>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-foreground">{children}</strong>
  ),
  a: ({ href = "", children }) => (
    <Link href={href} className="font-medium text-foreground underline underline-offset-4">
      {children}
    </Link>
  ),
};

export function LegalPage({ document }: { document: "terms" | "privacy" }) {
  const text = readFileSync(join(process.cwd(), "content", `${document}.md`), "utf8");

  return (
    <main className="flex-1">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-5 py-6 sm:py-10 print:max-w-none print:p-0">
        <header className="flex items-center justify-between print:hidden">
          <Link
            href="/"
            aria-label="Back to home"
            className="inline-flex h-12 items-center gap-2 text-lg font-bold"
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
            ShelfWatch
          </Link>
          <div className="flex items-center gap-1">
            <PrintButton />
            <ModeToggle />
          </div>
        </header>
        <article className="flex flex-col gap-4 pb-10 text-base leading-relaxed print:pb-0 print:text-black print:**:text-black">
          <Markdown components={components}>{text}</Markdown>
        </article>
      </div>
    </main>
  );
}
