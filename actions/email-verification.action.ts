"use server";

import { refresh } from "next/cache";

import {
  changeUnverifiedEmail,
  sendVerificationCode,
  verifyEmailCode,
} from "@/lib/auth/email-verification";
import { requireManagerSession, requirePermission } from "@/lib/auth/session";
import { ok } from "@/lib/core/action-result";
import { createAction } from "@/lib/core/safe-action";
import {
  changeEmailSchema,
  verifyEmailSchema,
} from "@/lib/validations/email-verification.validation";

// Sending and checking a code need no password, so someone who forgot it can still verify (auth-flow 4.8).
export const sendEmailCodeAction = createAction(async () => {
  const { user } = await requireManagerSession();
  await sendVerificationCode(user.id);
  refresh();
  return ok(null, "Code sent. Check your email.");
});

export const verifyEmailAction = createAction(verifyEmailSchema, async ({ code }) => {
  const { user } = await requireManagerSession();
  await verifyEmailCode(user.id, code);
  refresh();
  return ok(null, "Email verified");
});

export const changeEmailAction = createAction(changeEmailSchema, async ({ email }) => {
  const { user } = await requirePermission("manage.open");
  const result = await changeUnverifiedEmail(user.id, email);
  refresh();
  return result;
});
