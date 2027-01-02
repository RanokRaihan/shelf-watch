import { unstable_rethrow } from "next/navigation";

import { fail, type ActionFailure } from "@/lib/core/action-result";

export const OFFLINE_MESSAGE = "We couldn't reach the server. Check your connection and try again.";

/**
 * Awaits a server action in a form. TanStack Form hides a thrown error, so a request that
 * never got an answer becomes a normal failure. Redirects still pass through.
 */
export async function callAction<R>(call: Promise<R>): Promise<R | ActionFailure> {
  try {
    return await call;
  } catch (error) {
    unstable_rethrow(error);
    return fail("INTERNAL", OFFLINE_MESSAGE);
  }
}
