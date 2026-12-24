import { z } from "zod";

import { LAST_SEND_MINUTE, TIME_STEP_MINUTES } from "@/lib/sms/sms-config";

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

export const memberPullTextsSchema = z.object({
  userId: z.string().min(1).max(64),
  on: z.boolean(),
});
