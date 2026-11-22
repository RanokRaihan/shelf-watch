"use client";

import "./globals.css";
import { ErrorState } from "@/components/layout/error-state";
import { ThemeProvider } from "@/components/theme-provider";

// Replaces the root layout, so it brings its own document, styles and theme.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <title>Something went wrong | ShelfWatch</title>
          <main className="flex flex-1 flex-col bg-muted/40">
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-6 pb-[10vh]">
              <ErrorState error={error} retry={retry} />
            </div>
          </main>
        </ThemeProvider>
      </body>
    </html>
  );
}
