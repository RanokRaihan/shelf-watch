import { z } from "zod";

// Internal manager pages only, so the login can't be turned into an open redirect.
const MANAGER_NEXT = /^\/manage(\/[\w\-/]*)?(\?[\w\-=&%]*)?$/;

/** A safe place to land after `/manage/login`, or `/manage`. */
export function managerNextPath(value: unknown): string {
  if (typeof value !== "string" || !MANAGER_NEXT.test(value)) return "/manage";
  if (value.startsWith("/manage/login")) return "/manage";
  return value;
}

export const managerLoginSchema = z.object({
  // 72 is bcrypt's limit, matching signup.
  password: z
    .string()
    .min(1, "Enter your password")
    .max(72, "Password must be 72 characters or fewer"),
  next: z.string().optional().transform(managerNextPath),
});

export type ManagerLoginValues = z.input<typeof managerLoginSchema>;
