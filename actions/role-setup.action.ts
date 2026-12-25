"use server";

import { finishRoleSetup } from "@/lib/auth/role-setup";
import { ok } from "@/lib/core/action-result";
import { createAction } from "@/lib/core/safe-action";
import { roleNoun } from "@/lib/format/role";
import { roleSetupSchema } from "@/lib/validations/role-setup.validation";

// `finishRoleSetup()` checks the session itself.
export const finishRoleSetupAction = createAction(roleSetupSchema, async (values) => {
  const { role } = await finishRoleSetup(values);
  return ok(null, `You're now ${roleNoun(role)}.`);
});
