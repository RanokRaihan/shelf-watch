import { PrismaPg } from "@prisma/adapter-pg";
import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "@/app/generated/prisma/client";
import { createDbPool, sqlLabel } from "@/lib/core/db-pool";
import { startFakePostgres } from "./fake-postgres";

const LIMIT = 300;
const EMAIL = "someone@example.com";

describe("database pool", () => {
  let server: Awaited<ReturnType<typeof startFakePostgres>>;
  let pool: pg.Pool;
  let errors: ReturnType<typeof vi.spyOn>;

  function connect(config: pg.PoolConfig = {}) {
    pool = createDbPool({
      connectionString: server.url,
      connectionTimeoutMillis: LIMIT,
      query_timeout: LIMIT,
      ...config,
    });
    return new PrismaClient({ adapter: new PrismaPg(pool) });
  }
  const logged = () => errors.mock.calls.flat().join("\n");

  beforeEach(async () => {
    errors = vi.spyOn(console, "error").mockImplementation(() => {});
    server = await startFakePostgres();
  });
  afterEach(async () => {
    server.stop();
    vi.restoreAllMocks();
  });

  it("is the pool Prisma really uses", async () => {
    await connect().user.findFirst();
    expect(pool.totalCount).toBe(1);
  });

  it("fails a query on a dead connection, logs the step without values, and drops the connection", async () => {
    const db = connect();
    await db.user.findFirst();
    server.state.frozen = true;

    await expect(db.user.findFirst({ where: { email: EMAIL } })).rejects.toMatchObject({
      name: "DatabaseTimeoutError",
      stage: "query",
    });
    expect(logged()).toContain('SELECT "User"');
    expect(logged()).not.toContain(EMAIL);
    expect(pool.totalCount).toBe(0);

    server.state.frozen = false;
    await expect(db.user.findFirst()).resolves.toBeNull();
  });

  it("doesn't reuse a connection that died inside a transaction", async () => {
    const db = connect();
    await expect(
      db.$transaction(async (tx) => {
        await tx.user.findFirst();
        server.state.frozen = true;
        await tx.user.findFirst();
      }),
    ).rejects.toMatchObject({ name: "DatabaseTimeoutError" });

    server.state.frozen = false;
    await expect(db.user.findFirst()).resolves.toBeNull();
  });

  it("fails instead of waiting forever when every connection is busy", async () => {
    const db = connect({ max: 1, query_timeout: LIMIT * 3 });
    await db.user.findFirst();
    server.state.frozen = true;
    const busy = db.user.findFirst().catch(() => {});

    await expect(db.user.findFirst()).rejects.toMatchObject({
      name: "DatabaseTimeoutError",
      stage: "connect",
    });
    expect(logged()).toContain("no connection after");
    await busy;
  });
});

describe("sqlLabel", () => {
  it("keeps only the verb and table", () => {
    expect(sqlLabel('SELECT "public"."User"."id" FROM "public"."User" WHERE "email" = $1')).toBe('SELECT "User"');
    expect(sqlLabel('UPDATE "public"."Session" SET "x" = $1')).toBe('UPDATE "Session"');
    expect(sqlLabel('INSERT INTO "public"."Store" ("id") VALUES ($1)')).toBe('INSERT "Store"');
    expect(sqlLabel("BEGIN")).toBe("BEGIN");
  });
});
