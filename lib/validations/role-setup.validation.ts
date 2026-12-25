import { z } from "zod";

import { newPasswordFields } from "@/lib/validations/password-reset.validation";
import { emailSchema } from "@/lib/validations/register.validation";

export const roleSetupSchema = newPasswordFields.extend({ email: emailSchema }).refine(
  (values) => values.password === values.confirmPassword,
  {
    error: "Passwords don't match",
    path: ["confirmPassword"],
    when: (payload) => newPasswordFields.safeParse(payload.value).success,
  },
);

export type RoleSetupValues = z.infer<typeof roleSetupSchema>;
