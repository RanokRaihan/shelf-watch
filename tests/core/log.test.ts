import { describe, expect, it } from "vitest";

import { describeError, maskText } from "@/lib/core/log";

describe("maskText", () => {
  it.each([
    ["The 'To' number +15551234567 is not valid", "The 'To' number [number] is not valid"],
    ["call (555) 123-4567 now", "call [number] now"],
    ["sent to jo.doe+x@example.com.", "sent to [email]"],
    ["your code is 123456", "your code is [number]"],
    ["GET https://shelfwatch.app/join/abc failed", "GET [url] failed"],
    ["token Zk3_9aQ-77fjs02LmPqRstUv1 rejected", "token [token] rejected"],
  ])("masks %s", (input, output) => {
    expect(maskText(input)).toBe(output);
  });

  it("leaves ordinary text and timings alone", () => {
    const text = 'query timed out after 10000 ms: SELECT "Session"';
    expect(maskText(text)).toBe(text);
  });
});

describe("describeError", () => {
  it("keeps the name and code", () => {
    const error = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
    expect(describeError(error)).toBe("Error ECONNRESET: read ECONNRESET");
  });

  it("drops Prisma's validation message, which prints the query's values", () => {
    const error = Object.assign(new Error('name: "Jo Doe"'), { name: "PrismaClientValidationError" });
    expect(describeError(error)).toBe("PrismaClientValidationError");
  });
});
