"use server";

import {
  requestOwnPasswordReset,
  requestPasswordReset,
  resetPassword,
} from "@/lib/auth/password-reset";
import { ok } from "@/lib/core/action-result";
import { createAction } from "@/lib/core/safe-action";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
} from "@/lib/validations/password-reset.validation";

export const requestPasswordResetAction = createAction(
  forgotPasswordSchema,
  async ({ identifier }) => {
    await requestPasswordReset(identifier);
    return ok(null);
  },
);

export const requestOwnPasswordResetAction = createAction(async () => {
  await requestOwnPasswordReset();
  return ok(null, "Link sent. Check your email.");
});

export const resetPasswordAction = createAction(
  resetPasswordSchema,
  async ({ token, password }) => {
    await resetPassword(token, password);
    return ok(null, "Password changed");
  },
);
