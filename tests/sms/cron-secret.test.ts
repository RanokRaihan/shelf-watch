import { afterEach, describe, expect, it } from "vitest";

import { isCronRequest } from "@/lib/core/cron-secret";

describe("cron secret", () => {
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it("accepts only the exact bearer secret", () => {
    process.env.CRON_SECRET = "s3cret";
    expect(isCronRequest("Bearer s3cret")).toBe(true);
    expect(isCronRequest("Bearer s3cre")).toBe(false);
    expect(isCronRequest("s3cret")).toBe(false);
    expect(isCronRequest(null)).toBe(false);
  });

  it("refuses everything when no secret is set", () => {
    expect(isCronRequest("Bearer ")).toBe(false);
    expect(isCronRequest("Bearer undefined")).toBe(false);
  });
});
