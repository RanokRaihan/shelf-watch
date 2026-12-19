import { describe, expect, it } from "vitest";

import { passwordChangedEmail, passwordResetEmail } from "@/lib/email/password-reset-email";

describe("passwordResetEmail", () => {
  const url = "https://shelfwatch.test/reset-password/abc-123_x";

  it("has the link and expiry in both versions, and no link in the subject", () => {
    const { subject, text, html } = passwordResetEmail({ url, minutes: 30 });
    expect(text).toContain(url);
    expect(html).toContain(`href="${url}"`);
    expect(text).toContain("expires in 30 minutes");
    expect(html).toContain("expires in 30 minutes");
    expect(subject).not.toContain("http");
  });
});

describe("passwordChangedEmail", () => {
  it("links to a new reset in both versions", () => {
    const resetUrl = "https://shelfwatch.test/forgot-password";
    const { text, html } = passwordChangedEmail({ resetUrl });
    expect(text).toContain(resetUrl);
    expect(html).toContain(`href="${resetUrl}"`);
  });
});
