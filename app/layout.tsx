import type { Metadata } from "next";
import { Geist, Geist_Mono, Nunito_Sans, Instrument_Sans } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";

const instrumentSansHeading = Instrument_Sans({subsets:['latin'],variable:'--font-heading'});

const nunitoSans = Nunito_Sans({subsets:['latin'],variable:'--font-sans'});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const appUrl = process.env.APP_URL?.trim();

// In public/, not app/opengraph-image.jpg: Turbopack ignores the .alt.txt convention.
const shareImage = {
  url: "/og-image.jpg",
  width: 1200,
  height: 630,
  alt: "ShelfWatch: a phone scanning a product's barcode in a store aisle. Scan it. Set the pull date. Never miss an outdate.",
};

export const metadata: Metadata = {
  // Share previews need absolute image URLs.
  metadataBase: appUrl ? new URL(appUrl) : undefined,
  title: "ShelfWatch",
  description: "Track product pull dates by barcode scan.",
  openGraph: {
    siteName: "ShelfWatch",
    type: "website",
    title: "ShelfWatch",
    description: "Track product pull dates by barcode scan.",
    images: [shareImage],
  },
  twitter: { card: "summary_large_image", images: [shareImage] },
};

// Backstop for pages and their actions; the database and API limits are far below it.
export const maxDuration = 60;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("h-full", "antialiased", geistSans.variable, geistMono.variable, "font-sans", nunitoSans.variable, instrumentSansHeading.variable)}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          {children}
          <Toaster position="top-center" richColors={false} />
        </ThemeProvider>
      </body>
    </html>
  );
}
