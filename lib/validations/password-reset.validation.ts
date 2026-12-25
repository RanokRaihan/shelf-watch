import { z } from "zod";

import { passwordSchema } from "@/lib/validations/register.validation";
import { identifierSchema } from "@/lib/validations/sign-in.validation";

export const forgotPasswordSchema = z.object({ identifier: identifierSchema });

export const newPasswordFields = z.object({
  password: passwordSchema,
  confirmPassword: z.string().min(1, "Confirm your password"),
});

export const newPasswordSchema = newPasswordFields.refine(
  (values) => values.password === values.confirmPassword,
  {
    error: "Passwords don't match",
    path: ["confirmPassword"],
    when: (payload) => newPasswordFields.safeParse(payload.value).success,
  },
);

export const resetPasswordSchema = z
  .object({ token: z.string().min(1).max(200) })
  .and(newPasswordSchema);
