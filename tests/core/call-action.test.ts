import { redirect } from "next/navigation";
import { describe, expect, it, vi } from "vitest";

import { ok } from "@/lib/core/action-result";
import { callAction, OFFLINE_MESSAGE } from "@/lib/core/call-action";

// The client build of this module needs client React, which these tests don't load.
vi.mock("next/navigation", () => import("next/dist/client/components/navigation.react-server"));

describe("callAction", () => {
  it("passes the result through", async () => {
    await expect(callAction(Promise.resolve(ok(1)))).resolves.toEqual({ ok: true, data: 1 });
  });

  it("turns a failed request into a failure the form can show", async () => {
    await expect(callAction(Promise.reject(new TypeError("Failed to fetch")))).resolves.toEqual({
      ok: false,
      error: { code: "INTERNAL", message: OFFLINE_MESSAGE },
    });
  });

  it("lets a redirect through", async () => {
    await expect(callAction((async () => redirect("/pulls"))())).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT"),
    });
  });
});
