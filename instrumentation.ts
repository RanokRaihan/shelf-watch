export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!process.env.USDA_FDC_API_KEY) {
    console.warn("[lookup] USDA_FDC_API_KEY is not set; USDA FoodData Central lookups are skipped.");
  }
}
