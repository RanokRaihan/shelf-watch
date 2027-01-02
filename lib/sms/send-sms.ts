import "server-only";

import { logSlow } from "@/lib/core/log";
import { segmentCount } from "@/lib/sms/pull-text-message";

const SEND_TIMEOUT_MS = 8_000;
// Twilio: the number replied STOP, so carriers won't let us text it.
const UNSUBSCRIBED = 21610;

export type SmsResult =
  | { status: "SENT"; sid: string; segments: number }
  | { status: "OPTED_OUT"; error: string };

type TwilioReply = { sid?: string; num_segments?: string; code?: number; message?: string };

function asTimeout(error: unknown): never {
  if (error instanceof Error && error.name === "TimeoutError") {
    throw new Error(`Twilio didn't answer within ${SEND_TIMEOUT_MS} ms`);
  }
  throw error;
}

/** Sends one text through Twilio and throws if it wasn't accepted. In dev without keys it prints it instead. */
export async function sendSms(to: string, body: string): Promise<SmsResult> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const user = process.env.TWILIO_API_KEY_SID?.trim() || accountSid;
  const password = process.env.TWILIO_API_KEY_SECRET?.trim() || process.env.TWILIO_AUTH_TOKEN?.trim();
  const service = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim();
  const from = process.env.TWILIO_FROM?.trim();

  if (!accountSid && process.env.NODE_ENV === "development") {
    console.info(`[sms] to ${to}:\n${body}`);
    return { status: "SENT", sid: "dev", segments: segmentCount(body) };
  }
  if (!accountSid || !user || !password || !(service || from)) {
    throw new Error("TWILIO_ACCOUNT_SID, a token and TWILIO_FROM or TWILIO_MESSAGING_SERVICE_SID must be set");
  }

  const form = new URLSearchParams({ To: to, Body: body });
  if (service) form.set("MessagingServiceSid", service);
  else form.set("From", from!);

  const signal = AbortSignal.timeout(SEND_TIMEOUT_MS);
  const startedAt = performance.now();
  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form,
      signal,
    },
  ).catch(asTimeout);
  const reply = (await response.json().catch((error: unknown) => {
    if (signal.aborted) return asTimeout(error);
    return {};
  })) as TwilioReply;
  logSlow("[sms] Twilio", performance.now() - startedAt);

  if (!response.ok || !reply.sid) {
    const error = `Twilio ${response.status}${reply.code ? ` (${reply.code})` : ""}: ${reply.message ?? "no message"}`;
    if (reply.code === UNSUBSCRIBED) return { status: "OPTED_OUT", error };
    throw new Error(error);
  }
  const segments = Number.parseInt(reply.num_segments ?? "", 10);
  return { status: "SENT", sid: reply.sid, segments: segments > 0 ? segments : segmentCount(body) };
}
