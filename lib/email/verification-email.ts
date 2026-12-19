export type VerificationEmail = { subject: string; text: string; html: string };

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";

// Mail apps can't read theme tokens; these match the light theme in `app/globals.css`.
const COLOR = {
  primary: "#007595",
  text: "#090b0c",
  muted: "#5b6b70",
  border: "#e3e7e8",
  page: "#f1f3f3",
  card: "#ffffff",
};

/** The email with a manager's verification code. */
export function verificationEmail({ code, minutes }: { code: string; minutes: number }): VerificationEmail {
  const title = "Verify your email address";
  const intro =
    "To confirm the email address for your ShelfWatch manager account, enter this code on the Manage page.";
  const expiry = `This code expires in ${minutes} minutes. If you request a new code, this one will stop working.`;
  const privacy = "Keep this code private. ShelfWatch will never ask you for it by phone, text or email.";
  const ignore = "If you didn't request this code, you can safely ignore this email.";
  const footer = "This is an automated message from ShelfWatch.";
  const preview = `Enter this code in ShelfWatch to confirm your email. It expires in ${minutes} minutes.`;

  const body = `margin:0 0 16px;font-size:16px;line-height:24px;color:${COLOR.text}`;
  const small = `margin:0 0 12px;font-size:14px;line-height:20px;color:${COLOR.muted}`;

  return {
    subject: `${title} for ShelfWatch`,
    text: ["Hello,", intro, code, expiry, privacy, ignore, footer].join("\n\n"),
    html: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLOR.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLOR.page}" style="background-color:${COLOR.page};font-family:${FONT}">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;text-align:left">
<tr><td style="padding:0 4px 16px;font-size:20px;line-height:28px;font-weight:700;color:${COLOR.primary}">ShelfWatch</td></tr>
<tr><td bgcolor="${COLOR.card}" style="padding:32px 24px 20px;background-color:${COLOR.card};border:1px solid ${COLOR.border};border-top:4px solid ${COLOR.primary};border-radius:10px">
<h1 style="margin:0 0 20px;font-size:22px;line-height:28px;font-weight:700;color:${COLOR.text}">${title}</h1>
<p style="${body}">Hello,</p>
<p style="${body}">${intro}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0">
<tr><td align="center" bgcolor="${COLOR.page}" style="padding:20px 8px 20px 16px;background-color:${COLOR.page};border-radius:8px;font-family:${MONO};font-size:32px;line-height:40px;font-weight:700;letter-spacing:8px;color:${COLOR.text}">${code}</td></tr>
</table>
<p style="${body}">${expiry}</p>
<div style="margin:24px 0 20px;border-top:1px solid ${COLOR.border};font-size:0;line-height:0">&nbsp;</div>
<p style="${small}">${privacy}</p>
<p style="${small}">${ignore}</p>
</td></tr>
<tr><td style="padding:16px 4px 0;font-size:12px;line-height:18px;color:${COLOR.muted}">${footer}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`,
  };
}
