import "dotenv/config";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": import.meta.dirname },
    conditions: ["react-server"],
  },
  ssr: { resolve: { conditions: ["react-server"], externalConditions: ["react-server"] } },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Tests never touch the dev database: DB tests use TEST_DATABASE_URL or are skipped.
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://invalid/none" },
    fileParallelism: false,
  },
});
