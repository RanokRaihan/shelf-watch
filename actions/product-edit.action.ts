"use server";

import { requireManager, requireSession } from "@/lib/auth/session";
import { ok } from "@/lib/core/action-result";
import { createAction } from "@/lib/core/safe-action";
import {
  approveEditRequest,
  createEditRequest,
  dismissEditRequest,
} from "@/lib/products/edit-requests";
import { updateStoreProduct } from "@/lib/products/store-products";
import {
  editRequestActionSchema,
  requestProductEditSchema,
  updateStoreProductSchema,
} from "@/lib/validations/product-edit.validation";

// The store always comes from the session, never from the client.
async function manager() {
  const { user } = await requireManager();
  return { storeId: user.storeId, userId: user.id };
}

export const requestProductEditAction = createAction(requestProductEditSchema, async (values) => {
  const { user } = await requireSession();
  const { replaced } = await createEditRequest({ storeId: user.storeId, userId: user.id }, values);
  return ok({ replaced }, replaced ? "Your suggestion was updated." : "Sent to your manager.");
});

export const updateStoreProductAction = createAction(updateStoreProductSchema, async (values) => {
  const { name } = await updateStoreProduct(await manager(), values);
  return ok({ name }, `${name} was saved.`);
});

export const approveEditRequestAction = createAction(
  editRequestActionSchema,
  async ({ requestId }) => {
    const { name } = await approveEditRequest(await manager(), requestId);
    return ok({ name }, `Renamed to ${name}.`);
  },
);

export const dismissEditRequestAction = createAction(
  editRequestActionSchema,
  async ({ requestId }) => {
    await dismissEditRequest(await manager(), requestId);
    return ok(undefined, "Request dismissed.");
  },
);
