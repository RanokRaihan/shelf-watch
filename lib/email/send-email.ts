import "server-only";

import { Resend } from "resend";

import { logSlow } from "@/lib/core/log";

const SEND_TIMEOUT_MS = 8_000;

export type EmailMessage = { to: string; subject: string; text: string; html: string };

function timeout(ms: number): { promise: Promise<never>; clear: () => void } {
  let timer: NodeJS.Timeout;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Resend didn't answer within ${ms} ms`)), ms);
  });
  return { promise, clear: () => clearTimeout(timer) };
}

/** Sends one email through Resend and throws if it wasn't accepted. In dev without a key it prints the email instead. */
export async function sendEmail(message: EmailMessage): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();

  if (!apiKey && process.env.NODE_ENV === "development") {
    console.info(`[email] to ${message.to}: ${message.subject}\n${message.text}`);
    return;
  }
  if (!apiKey || !from) throw new Error("RESEND_API_KEY and EMAIL_FROM must both be set");

  const startedAt = performance.now();
  const limit = timeout(SEND_TIMEOUT_MS);
  try {
    const { error } = await Promise.race([
      new Resend(apiKey).emails.send({ from, ...message }),
      limit.promise,
    ]);
    logSlow("[email] Resend", performance.now() - startedAt);
    if (error) throw new Error(`Resend refused the email: ${error.name}: ${error.message}`);
  } finally {
    limit.clear();
  }
}
