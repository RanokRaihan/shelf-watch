"use server";

import { redirect } from "next/navigation";

import { forgetDevice } from "@/lib/auth/forget-device";
import { createAction } from "@/lib/core/safe-action";

// No session check: it also runs from the PIN screen, and only affects the calling phone.
export const forgetDeviceAction = createAction(async () => {
  await forgetDevice();
  redirect("/unlock");
});
