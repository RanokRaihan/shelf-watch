import {
  EMAIL_FOOTER,
  emailCode,
  emailLayout,
  emailParagraph,
  type EmailContent,
} from "@/lib/email/email-layout";

/** The email with a manager's verification code. */
export function verificationEmail({ code, minutes }: { code: string; minutes: number }): EmailContent {
  const title = "Verify your email address";
  const intro =
    "To confirm the email address for your ShelfWatch manager account, enter this code in ShelfWatch.";
  const expiry = `This code expires in ${minutes} minutes. If you request a new code, this one will stop working.`;
  const privacy = "Keep this code private. ShelfWatch will never ask you for it by phone, text or email.";
  const ignore = "If you didn't request this code, you can safely ignore this email.";

  return {
    subject: `${title} for ShelfWatch`,
    text: ["Hello,", intro, code, expiry, privacy, ignore, EMAIL_FOOTER].join("\n\n"),
    html: emailLayout({
      title,
      preview: `Enter this code in ShelfWatch to confirm your email. It expires in ${minutes} minutes.`,
      content: [emailParagraph("Hello,"), emailParagraph(intro), emailCode(code), emailParagraph(expiry)],
      notes: [privacy, ignore],
    }),
  };
}
