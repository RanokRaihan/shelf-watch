export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV === "production" && !process.env.APP_URL?.trim()) {
    console.warn("[auth] APP_URL is not set; password reset emails can't be sent.");
  }
  if (process.env.NODE_ENV === "production" && (!process.env.TWILIO_ACCOUNT_SID || !process.env.CRON_SECRET)) {
    console.warn("[sms] TWILIO_ACCOUNT_SID or CRON_SECRET is not set; daily pull texts can't be sent.");
  }
  if (!process.env.USDA_FDC_API_KEY) {
    console.warn("[lookup] USDA_FDC_API_KEY is not set; USDA FoodData Central lookups are skipped.");
  }
}
