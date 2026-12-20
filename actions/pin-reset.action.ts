"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import {
  cancelPinReset,
  requestPinReset,
  requestPinResetOnNewPhone,
  resetPinWithPassword,
} from "@/lib/auth/pin-reset";
import { createAction } from "@/lib/core/safe-action";
import {
  newPhonePinResetSchema,
  passwordPinResetSchema,
  pinResetRequestSchema,
} from "@/lib/validations/pin-reset.validation";

// Each `lib/` function checks the phone itself (trusted device or guest).
export const requestPinResetAction = createAction(pinResetRequestSchema, async ({ pin }) => {
  await requestPinReset(pin);
  refresh();
  return null;
});

export const cancelPinResetAction = createAction(async () => {
  await cancelPinReset();
  refresh();
  return null;
});

export const requestPinResetOnNewPhoneAction = createAction(newPhonePinResetSchema, (values) =>
  requestPinResetOnNewPhone(values),
);

export const resetPinWithPasswordAction = createAction(
  passwordPinResetSchema,
  async ({ password, pin }) => {
    await resetPinWithPassword(password, pin);
    redirect("/pulls");
  },
);
