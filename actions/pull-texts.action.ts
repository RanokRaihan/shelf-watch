"use server";

import { ok } from "@/lib/core/action-result";
import { createAction } from "@/lib/core/safe-action";
import { requirePermission } from "@/lib/auth/session";
import { minuteLabel } from "@/lib/format/time-of-day";
import { setMemberPullTexts, setPullTextTime } from "@/lib/sms/pull-texts";
import { memberPullTextsSchema, pullTextTimeSchema } from "@/lib/validations/pull-texts.validation";

async function actor() {
  const { user } = await requirePermission("store.settings");
  return { storeId: user.storeId };
}

export const setPullTextTimeAction = createAction(pullTextTimeSchema, async ({ minute }) => {
  await setPullTextTime(await actor(), minute);
  return ok(
    { minute },
    minute === null ? "Daily texts are off." : `Daily texts go out at ${minuteLabel(minute)}.`,
  );
});

export const setMemberPullTextsAction = createAction(
  memberPullTextsSchema,
  async ({ userId, on }) => {
    const { name } = await setMemberPullTexts(await actor(), userId, on);
    return ok({ name }, on ? `${name} will get the daily text.` : `${name} won't get texts anymore.`);
  },
);
