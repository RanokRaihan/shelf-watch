import { describe, expect, it } from "vitest";

import { pullDayForOffset } from "@/lib/pulls/pull-dates";
import { pullItemFieldsSchema } from "@/lib/validations/scan.validation";

const TODAY = "2026-12-31";
const TOMORROW = "2027-01-01";
const base = { expiryDate: "", pullDate: TOMORROW, aisle: "", section: "", shelf: "" };

function problems(values: Partial<typeof base>) {
  const result = pullItemFieldsSchema(TODAY).safeParse({ ...base, ...values });
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("pull dates", () => {
  it("start tomorrow", () => {
    expect(problems({})).toEqual([]);
    expect(problems({ pullDate: TODAY })).toEqual(["Pull date must be tomorrow or later"]);
    expect(problems({ pullDate: "2026-12-30" })).toEqual(["Pull date must be tomorrow or later"]);
  });

  it("give one message at a time", () => {
    expect(problems({ pullDate: "" })).toEqual(["Pick a pull date"]);
    expect(problems({ pullDate: "2027-02-30" })).toEqual(["Pick a valid date"]);
    expect(problems({ pullDate: "2040-01-01" })).toEqual(["That's more than 5 years away. Check the year."]);
    expect(problems({ expiryDate: "soon" })).toEqual(["Pick a valid date"]);
  });

  it("need an expiry date of tomorrow or later, if there is one", () => {
    expect(problems({ expiryDate: TOMORROW })).toEqual([]);
    expect(problems({ expiryDate: TODAY })).toEqual(["Expiry date must be tomorrow or later"]);
  });

  it("from an offset never land before tomorrow", () => {
    expect(pullDayForOffset("2027-01-07", "1w", TODAY)).toEqual({ pullDate: TOMORROW, clampedToTomorrow: true });
    expect(pullDayForOffset("2027-01-08", "1w", TODAY)).toEqual({ pullDate: TOMORROW, clampedToTomorrow: false });
  });
});
