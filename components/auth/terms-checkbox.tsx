import Link from "next/link";

const LINK_CLASS = "font-medium text-foreground underline underline-offset-4";

// New tab, so a half-filled form isn't lost.
export function TermsNotice({ buttonLabel }: { buttonLabel: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      By clicking &ldquo;{buttonLabel}&rdquo;, you agree to our{" "}
      <Link href="/terms" target="_blank" className={LINK_CLASS}>
        Terms and Conditions
      </Link>{" "}
      and acknowledge our{" "}
      <Link href="/privacy" target="_blank" className={LINK_CLASS}>
        Privacy Policy
      </Link>
      .
    </p>
  );
}
