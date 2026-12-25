import { z } from "zod";

import { emailSchema } from "@/lib/validations/register.validation";

export const EMAIL_CODE_LENGTH = 6;

export const verifyEmailSchema = z.object({
  code: z
    .string()
    // Mail apps sometimes copy the code with spaces.
    .transform((value) => value.replace(/\s/g, ""))
    .pipe(
      z
        .string()
        .regex(new RegExp(`^\\d{${EMAIL_CODE_LENGTH}}$`), `Enter the ${EMAIL_CODE_LENGTH}-digit code`),
    ),
});

export const changeEmailSchema = z.object({ email: emailSchema });
