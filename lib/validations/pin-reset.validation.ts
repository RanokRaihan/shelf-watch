import { z } from "zod";

import { joinTokenSchema } from "@/lib/validations/join.validation";
import { pinSchema, usernameSchema } from "@/lib/validations/register.validation";

export const RESET_CODE_LENGTH = 4;

const newPinFields = z.object({
  pin: pinSchema,
  confirmPin: z.string().min(1, "Confirm your PIN"),
});

// The `when` lets the mismatch show in the same submit as other errors.
const pinMismatch = {
  error: "PINs don't match",
  path: ["confirmPin"],
  when: (payload: { value: unknown }) => newPinFields.safeParse(payload.value).success,
};

const pinsMatch = (values: { pin: string; confirmPin: string }) => values.pin === values.confirmPin;

const passwordField = z.string().min(1, "Enter your password").max(200);

export const pinResetRequestSchema = newPinFields.refine(pinsMatch, pinMismatch);

export const newPhonePinResetSchema = newPinFields
  .extend({ token: joinTokenSchema, username: usernameSchema })
  .refine(pinsMatch, pinMismatch);

export type NewPhonePinResetValues = z.infer<typeof newPhonePinResetSchema>;

export const passwordPinResetSchema = newPinFields
  .extend({ password: passwordField })
  .refine(pinsMatch, pinMismatch);

export type PinResetIdentity = "username" | "password";

/** The shared client form: checks the extra field only when it's shown. */
export function newPinFormSchema(identity?: PinResetIdentity) {
  return newPinFields
    .extend({
      username: identity === "username" ? usernameSchema : z.string(),
      password: identity === "password" ? passwordField : z.string(),
    })
    .refine(pinsMatch, pinMismatch);
}

export const approvePinResetSchema = z.object({
  userId: z.string().min(1).max(64),
  code: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${RESET_CODE_LENGTH}}$`),
      `Enter the ${RESET_CODE_LENGTH}-digit code from their phone`,
    ),
});
