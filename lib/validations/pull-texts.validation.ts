import { z } from "zod";

import { LAST_SEND_MINUTE, TIME_STEP_MINUTES } from "@/lib/sms/sms-config";
import { verifyEmailSchema } from "@/lib/validations/email-verification.validation";
import { phoneSchema } from "@/lib/validations/register.validation";

// The store comes from the session, never from here.
export const pullTextTimeSchema = z.object({
  minute: z
    .number()
    .int()
    .min(0)
    .max(LAST_SEND_MINUTE)
    .multipleOf(TIME_STEP_MINUTES)
    .nullable(),
});

// Off only: people turn on their own texts.
export const turnOffMemberPullTextsSchema = z.object({ userId: z.string().min(1).max(64) });

export const confirmPhoneCodeSchema = z.object({ code: verifyEmailSchema.shape.code });

export const changePhoneSchema = z.object({ phone: phoneSchema });
