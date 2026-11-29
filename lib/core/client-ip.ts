import "server-only";

import { headers } from "next/headers";

// Trusts the proxy to overwrite `x-forwarded-for`; the first entry is the client.
export async function getClientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip")?.trim() || "unknown";
}
