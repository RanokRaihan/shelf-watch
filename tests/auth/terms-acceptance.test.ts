import { describe, expect, it } from "vitest";

import { joinSchema } from "@/lib/validations/join.validation";
import { registerSchema } from "@/lib/validations/register.validation";

const person = {
  name: "Ann",
  username: "ann",
  phone: "+12155550123",
  pin: "1234",
  confirmPin: "1234",
  acceptTerms: true,
  acceptPrivacy: true,
};
const register = {
  ...person,
  storeName: "Corner Shop",
  location: "",
  timezone: "America/New_York",
  email: "ann@example.com",
  password: "password1",
  confirmPassword: "password1",
};
const join = { ...person, token: "token" };

describe.each([
  ["registerSchema", registerSchema, register],
  ["joinSchema", joinSchema, join],
])("%s", (_name, schema, values) => {
  it("passes when both are accepted", () => {
    expect(schema.safeParse(values).success).toBe(true);
  });

  it.each(["acceptTerms", "acceptPrivacy"])("needs %s", (key) => {
    for (const value of [false, undefined]) {
      const result = schema.safeParse({ ...values, [key]: value });
      expect(result.error?.issues.map((issue) => issue.path)).toEqual([[key]]);
    }
  });
});
