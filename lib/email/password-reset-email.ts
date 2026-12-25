import {
  EMAIL_FOOTER,
  emailButton,
  emailLayout,
  emailParagraph,
  emailPlainLink,
  type EmailContent,
} from "@/lib/email/email-layout";

/** The email with a password reset link. */
export function passwordResetEmail({ url, minutes }: { url: string; minutes: number }): EmailContent {
  const title = "Reset your password";
  const intro =
    "We received a request to reset the password for your ShelfWatch account. Use the link below to choose a new one.";
  const expiry = `This link expires in ${minutes} minutes and works once. If you request a new link, this one will stop working.`;
  const ignore =
    "If you didn't request this, you can safely ignore this email. Your password won't change.";
  const privacy = "Keep this link private. Anyone who has it can set a new password for your account.";

  return {
    subject: "Reset your ShelfWatch password",
    text: ["Hello,", intro, url, expiry, privacy, ignore, EMAIL_FOOTER].join("\n\n"),
    html: emailLayout({
      title,
      preview: `Choose a new ShelfWatch password. This link expires in ${minutes} minutes.`,
      content: [
        emailParagraph("Hello,"),
        emailParagraph(intro),
        emailButton("Choose a new password", url),
        emailParagraph(expiry),
      ],
      notes: [`If the button doesn't work, open this link: ${emailPlainLink(url)}`, privacy, ignore],
    }),
  };
}

/** The security email sent after a password was reset. */
export function passwordChangedEmail({ resetUrl }: { resetUrl: string }): EmailContent {
  const title = "Your password was changed";
  const intro =
    "The password for your ShelfWatch account was just changed. For your security, we signed you out everywhere.";
  const fine = "If you made this change, you don't need to do anything.";
  const warning =
    "If you didn't, someone may have access to your email. Secure your email account first, then reset your ShelfWatch password here:";

  return {
    subject: "Your ShelfWatch password was changed",
    text: ["Hello,", intro, fine, `${warning} ${resetUrl}`, EMAIL_FOOTER].join("\n\n"),
    html: emailLayout({
      title,
      preview: "If this wasn't you, reset your password right away.",
      content: [emailParagraph("Hello,"), emailParagraph(intro), emailParagraph(fine)],
      notes: [`${warning} ${emailPlainLink(resetUrl)}`],
    }),
  };
}
