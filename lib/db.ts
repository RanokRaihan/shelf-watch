import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/app/generated/prisma/client";
import { createDbPool, DB_TIMEOUT_MS } from "@/lib/core/db-pool";

// Single shared Prisma client and pool. On `globalThis`, because hot reloads and
// production bundles can both load this file more than once.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const pool = createDbPool({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({
    adapter: new PrismaPg(pool),
    transactionOptions: { maxWait: DB_TIMEOUT_MS },
  });
}

export const db = (globalForPrisma.prisma ??= createClient());
