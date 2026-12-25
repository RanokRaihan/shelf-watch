"use server";

import { createAction } from "@/lib/core/safe-action";
import { requirePermission } from "@/lib/auth/session";
import { rotateJoinLink } from "@/lib/store/store-invite";

// Rotate the store's join link. The permission check runs first
// (`createAction` rethrows its redirect). The store comes from the session, never the client.
export const rotateJoinLinkAction = createAction(async () => {
  const { user } = await requirePermission("joinLink.manage");
  await rotateJoinLink({ storeId: user.storeId, userId: user.id });
});
