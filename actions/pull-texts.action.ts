"use server";

import { refresh } from "next/cache";

import { requirePermission } from "@/lib/auth/session";
import { ok } from "@/lib/core/action-result";
import { createAction } from "@/lib/core/safe-action";
import { minuteLabel } from "@/lib/format/time-of-day";
import {
  changeOwnPhone,
  confirmPhoneCode,
  turnOffOwnPullTexts,
  turnOnOwnPullTexts,
} from "@/lib/sms/pull-text-opt-in";
import { setPullTextTime, turnOffMemberPullTexts } from "@/lib/sms/pull-texts";
import {
  changePhoneSchema,
  confirmPhoneCodeSchema,
  pullTextTimeSchema,
  turnOffMemberPullTextsSchema,
} from "@/lib/validations/pull-texts.validation";

const next = "/manage/settings";

// Your own texts. These take no user id, so nobody can turn on someone else's.
async function ownUserId() {
  const { user } = await requirePermission("pullTexts.receive", { next });
  return user.id;
}

async function storeActor() {
  const { user } = await requirePermission("store.settings", { next });
  return { storeId: user.storeId };
}

const TEXTS_ON = "Daily texts are on.";

export const turnOnPullTextsAction = createAction(async () => {
  const { status } = await turnOnOwnPullTexts(await ownUserId());
  refresh();
  return ok({ status }, status === "on" ? TEXTS_ON : "Code sent. Check your texts.");
});

export const confirmPhoneCodeAction = createAction(confirmPhoneCodeSchema, async ({ code }) => {
  await confirmPhoneCode(await ownUserId(), code);
  refresh();
  return ok(null, TEXTS_ON);
});

export const turnOffPullTextsAction = createAction(async () => {
  await turnOffOwnPullTexts(await ownUserId());
  refresh();
  return ok(null, "Daily texts are off.");
});

export const changePhoneAction = createAction(changePhoneSchema, async ({ phone }) => {
  await changeOwnPhone(await ownUserId(), phone);
  refresh();
  return ok(null, "Phone number saved.");
});

export const setPullTextTimeAction = createAction(pullTextTimeSchema, async ({ minute }) => {
  await setPullTextTime(await storeActor(), minute);
  refresh();
  return ok(
    { minute },
    minute === null ? "Daily texts are off for the store." : `Daily texts go out at ${minuteLabel(minute)}.`,
  );
});

export const turnOffMemberPullTextsAction = createAction(
  turnOffMemberPullTextsSchema,
  async ({ userId }) => {
    const { name } = await turnOffMemberPullTexts(await storeActor(), userId);
    refresh();
    return ok({ name }, `${name} won't get texts anymore.`);
  },
);
