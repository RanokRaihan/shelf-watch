import { describe, expect, it } from "vitest";

import { verificationEmail } from "@/lib/email/verification-email";

describe("verificationEmail", () => {
  it.each(["482916", "001234"])("shows code %s and the expiry in both versions", (code) => {
    const { text, html } = verificationEmail({ code, minutes: 15 });
    expect(text.match(/\d{6}/)?.[0]).toBe(code);
    expect(html).toContain(`>${code}<`);
    expect(text).toContain("expires in 15 minutes");
    expect(html).toContain("expires in 15 minutes");
  });

  it("keeps the code out of the subject", () => {
    expect(verificationEmail({ code: "482916", minutes: 15 }).subject).not.toContain("482916");
  });
});
