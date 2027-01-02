import type { Instrumentation } from "next";

import { isDirectNeonUrl } from "@/lib/core/db-url";
import { describeError } from "@/lib/core/log";

// The route pattern only: a real path can hold a reset or join token.
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  console.error(
    `[request] ${request.method} ${context.routePath} (${context.routeType}) failed: ${describeError(error)}`,
  );
};

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV === "production" && !process.env.APP_URL?.trim()) {
    console.warn("[auth] APP_URL is not set; password reset emails can't be sent.");
  }
  if (process.env.NODE_ENV === "production" && (!process.env.TWILIO_ACCOUNT_SID || !process.env.CRON_SECRET)) {
    console.warn("[sms] TWILIO_ACCOUNT_SID or CRON_SECRET is not set; daily pull texts can't be sent.");
  }
  if (process.env.NODE_ENV === "production" && isDirectNeonUrl(process.env.DATABASE_URL)) {
    console.warn("[db] DATABASE_URL is Neon's direct URL; use the pooled one (its host has -pooler).");
  }
  if (!process.env.USDA_FDC_API_KEY) {
    console.warn("[lookup] USDA_FDC_API_KEY is not set; USDA FoodData Central lookups are skipped.");
  }
}
