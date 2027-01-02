import "server-only";

import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";

import { logError, logSlow } from "@/lib/core/log";

export const DB_TIMEOUT_MS = 10_000;

const POOL_LIMITS = {
  max: 10,
  // Short, because `attachDatabasePool` keeps the instance awake this long after the last query.
  idleTimeoutMillis: 5_000,
  connectionTimeoutMillis: DB_TIMEOUT_MS,
  query_timeout: DB_TIMEOUT_MS,
} satisfies pg.PoolConfig;

export class DatabaseTimeoutError extends Error {
  readonly stage: "connect" | "query";

  constructor(stage: "connect" | "query", message: string) {
    super(message);
    this.name = "DatabaseTimeoutError";
    this.stage = stage;
  }
}

/** By name, because bundles that share the pool can each have their own copy of the class. */
export function isDatabaseTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "DatabaseTimeoutError";
}

/** The SQL verb and table, like `SELECT "Session"`. Never the values. */
export function sqlLabel(sql: string): string {
  const verb = /^\s*([a-z]+)/i.exec(sql)?.[1]?.toUpperCase() ?? "query";
  const table = /\b(?:FROM|INTO|UPDATE)\s+(?:"\w+"\.)?("\w+")/i.exec(sql)?.[1];
  return table ? `${verb} ${table}` : verb;
}

type QueryInput = string | { text?: string };
type QueryCallback = (error: Error | undefined, result?: unknown) => void;
type RawQuery = (input: unknown, values?: unknown, callback?: unknown) => Promise<unknown> | undefined;

class TimedClient extends pg.Client {
  private timedOut = false;

  private finish(label: string, startedAt: number, error?: Error): Error | undefined {
    const ms = Math.round(performance.now() - startedAt);
    if (!error) {
      logSlow(`[db] ${label}`, ms);
      return undefined;
    }
    if (error.message === "Query read timeout") {
      this.timedOut = true;
      // Prisma releases a timed-out transaction's connection as healthy. A destroyed socket makes the pool drop it.
      (this as unknown as { connection: { stream: { destroy(): void } } }).connection.stream.destroy();
      const message = `query timed out after ${ms} ms: ${label}`;
      console.error(`[db] ${message}`);
      return new DatabaseTimeoutError("query", message);
    }
    // Errors from Postgres itself (like a taken username) are the caller's to handle.
    if (!(error instanceof pg.DatabaseError) && !this.timedOut) {
      logError(`[db] query failed after ${ms} ms: ${label}`, error);
    }
    return error;
  }

  // @ts-expect-error pg's overloads can't be written as one signature.
  override query(input: QueryInput, values?: unknown, callback?: unknown) {
    const label = sqlLabel(typeof input === "string" ? input : (input.text ?? ""));
    const startedAt = performance.now();
    const query = super.query.bind(this) as unknown as RawQuery;
    const done = (typeof values === "function" ? values : callback) as QueryCallback | undefined;

    if (done) {
      const params = typeof values === "function" ? undefined : values;
      return query(input, params, (error: Error | undefined, result: unknown) =>
        done(this.finish(label, startedAt, error ?? undefined), result),
      );
    }
    return query(input, values)?.then(
      (result) => {
        this.finish(label, startedAt);
        return result;
      },
      (error: Error) => {
        throw this.finish(label, startedAt, error);
      },
    );
  }
}

type ConnectCallback = (
  error: Error | undefined,
  client: pg.PoolClient | undefined,
  release: (error?: unknown) => void,
) => void;

class TimedPool extends pg.Pool {
  private finish(startedAt: number, error?: Error): Error | undefined {
    const ms = Math.round(performance.now() - startedAt);
    const counts = `(total ${this.totalCount}, idle ${this.idleCount}, waiting ${this.waitingCount})`;
    if (!error) {
      logSlow(`[db] getting a connection ${counts}`, ms);
      return undefined;
    }
    if (/timeout/i.test(error.message)) {
      const message = `no connection after ${ms} ms ${counts}`;
      console.error(`[db] ${message}`);
      return new DatabaseTimeoutError("connect", message);
    }
    logError(`[db] connecting failed after ${ms} ms ${counts}`, error);
    return error;
  }

  override connect(): Promise<pg.PoolClient>;
  override connect(callback: ConnectCallback): void;
  override connect(callback?: ConnectCallback): Promise<pg.PoolClient> | void {
    const startedAt = performance.now();
    if (callback) {
      super.connect((error, client, release) =>
        callback(this.finish(startedAt, error ?? undefined), client, release),
      );
      return;
    }
    return super.connect().then(
      (client) => {
        this.finish(startedAt);
        return client;
      },
      (error: Error) => {
        throw this.finish(startedAt, error);
      },
    );
  }
}

/** The app's Postgres pool, with a time limit on every wait. Only `lib/db.ts` creates one. */
export function createDbPool(config: pg.PoolConfig): pg.Pool {
  const pool = new TimedPool({
    ...POOL_LIMITS,
    ...config,
    Client: TimedClient as unknown as pg.PoolConfig["Client"],
  });
  pool.on("error", (error) => logError("[db] idle connection lost", error));
  // Idle timers stop while Vercel pauses an instance, so this closes idle connections before the pause.
  attachDatabasePool(pool);
  return pool;
}
