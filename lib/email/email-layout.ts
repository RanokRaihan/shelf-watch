export type EmailContent = { subject: string; text: string; html: string };

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";

// Mail apps can't read theme tokens; these follow the light theme in `app/globals.css`.
const COLOR = {
  primary: "#007595",
  text: "#090b0c",
  muted: "#5b6b70",
  border: "#e3e7e8",
  page: "#f1f3f3",
  card: "#ffffff",
};

export const EMAIL_FOOTER = "This is an automated message from ShelfWatch.";

// These put text in the HTML unescaped, so never pass anything a user typed.

export function emailParagraph(text: string): string {
  return `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:${COLOR.text}">${text}</p>`;
}

function emailNote(text: string): string {
  return `<p style="margin:0 0 12px;font-size:14px;line-height:20px;color:${COLOR.muted}">${text}</p>`;
}

export function emailCode(code: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0">
<tr><td align="center" bgcolor="${COLOR.page}" style="padding:20px 8px 20px 16px;background-color:${COLOR.page};border-radius:8px;font-family:${MONO};font-size:32px;line-height:40px;font-weight:700;letter-spacing:8px;color:${COLOR.text}">${code}</td></tr>
</table>`;
}

export function emailButton(label: string, url: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0">
<tr><td align="center" bgcolor="${COLOR.primary}" style="background-color:${COLOR.primary};border-radius:8px"><a href="${url}" style="display:block;padding:14px 20px;font-size:16px;line-height:24px;font-weight:700;color:${COLOR.card};text-decoration:none">${label}</a></td></tr>
</table>`;
}

export function emailPlainLink(url: string): string {
  return `<a href="${url}" style="color:${COLOR.primary};word-break:break-all">${url}</a>`;
}

/** The shared frame: name, white card, small notes under a line, footer. `preview` is the hidden inbox line. */
export function emailLayout({
  title,
  preview,
  content,
  notes,
}: {
  title: string;
  preview: string;
  content: string[];
  notes: string[];
}): string {
  return `<!DOCTYPE html>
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
${content.join("\n")}
<div style="margin:24px 0 20px;border-top:1px solid ${COLOR.border};font-size:0;line-height:0">&nbsp;</div>
${notes.map(emailNote).join("\n")}
</td></tr>
<tr><td style="padding:16px 4px 0;font-size:12px;line-height:18px;color:${COLOR.muted}">${EMAIL_FOOTER}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
