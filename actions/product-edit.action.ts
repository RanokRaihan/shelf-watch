"use server";

import { requirePermission, requireSession } from "@/lib/auth/session";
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
async function editor() {
  const { user } = await requirePermission("products.edit");
  return { storeId: user.storeId, userId: user.id };
}

// Open to every role; only `editor()` actions decide on it.
export const requestProductEditAction = createAction(requestProductEditSchema, async (values) => {
  const { user } = await requireSession();
  const { replaced } = await createEditRequest({ storeId: user.storeId, userId: user.id }, values);
  return ok({ replaced }, replaced ? "Your suggestion was updated." : "Suggestion sent.");
});

export const updateStoreProductAction = createAction(updateStoreProductSchema, async (values) => {
  const { name } = await updateStoreProduct(await editor(), values);
  return ok({ name }, `${name} was saved.`);
});

export const approveEditRequestAction = createAction(
  editRequestActionSchema,
  async ({ requestId }) => {
    const { name } = await approveEditRequest(await editor(), requestId);
    return ok({ name }, `Renamed to ${name}.`);
  },
);

export const dismissEditRequestAction = createAction(
  editRequestActionSchema,
  async ({ requestId }) => {
    await dismissEditRequest(await editor(), requestId);
    return ok(undefined, "Request dismissed.");
  },
);
