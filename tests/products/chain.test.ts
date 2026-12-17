import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const capped = new Set<string>();
vi.mock("@/lib/core/rate-limit", () => ({
  hitRateLimit: vi.fn(async (key: string) => ![...capped].some((source) => key.includes(`:${source}:`))),
}));
vi.mock("@/lib/products/lookup/lookup-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/products/lookup/lookup-config")>()),
  CHAIN_BUDGET_MS: 300,
  PROVIDER_TIMEOUT_MS: 200,
}));

const { lookUpExternalProduct } = await import("@/lib/products/lookup/lookup-external-product");

type Reply = { status: number; body?: unknown } | "hang" | "throw";
type Routes = Partial<Record<"fda" | "off" | "usda" | "upc", Reply>>;

const DRUG_GTIN = "00300450449108";
const FOOD_GTIN = "03017620422003";

const HOSTS = {
  "api.fda.gov": "fda",
  "world.openfoodfacts.org": "off",
  "api.nal.usda.gov": "usda",
  "api.upcitemdb.com": "upc",
} as const;

const NOT_FOUND: Required<Routes> = {
  fda: { status: 404, body: { error: { code: "NOT_FOUND" } } },
  off: { status: 404, body: { status: 0 } },
  usda: { status: 200, body: { foods: [] } },
  upc: { status: 200, body: { code: "OK", total: 0, items: [] } },
};

let calls: string[];

function stubFetch(routes: Routes) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init: RequestInit) => {
      const name = HOSTS[new URL(input).hostname as keyof typeof HOSTS];
      calls.push(name);
      const reply = routes[name] ?? NOT_FOUND[name];
      if (reply === "throw") throw new Error("network down");
      if (reply === "hang") {
        return new Promise<Response>((_, reject) => {
          init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        });
      }
      return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status });
    }),
  );
}

const offFound = { status: 200, body: { status: 1, product: { product_name: "Nutella", product_type: "food" } } };
const upcFound = { status: 200, body: { code: "OK", total: 1, items: [{ title: "Pond liner", brand: "DeWitt" }] } };

beforeEach(() => {
  capped.clear();
  vi.stubEnv("USDA_FDC_API_KEY", "test-key");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("provider chain", () => {
  it("asks openFDA first only for 003 GTINs", async () => {
    stubFetch({});
    await lookUpExternalProduct(DRUG_GTIN);
    expect(calls).toEqual(["fda", "off", "usda", "upc"]);

    stubFetch({});
    await lookUpExternalProduct(FOOD_GTIN);
    expect(calls).toEqual(["off", "usda", "upc"]);
  });

  it("stops at the first provider that knows the item", async () => {
    stubFetch({ off: offFound, upc: upcFound });
    const result = await lookUpExternalProduct(FOOD_GTIN);
    expect(result).toMatchObject({ kind: "found", source: "OPEN_FOOD_FACTS" });
    expect(calls).toEqual(["off"]);
  });

  it("falls through to a later provider", async () => {
    stubFetch({ upc: upcFound });
    const result = await lookUpExternalProduct(FOOD_GTIN);
    expect(result).toMatchObject({ kind: "found", source: "UPCITEMDB", product: { name: "Pond liner" } });
  });

  it("is not-found when every provider that ran said not found", async () => {
    stubFetch({});
    expect(await lookUpExternalProduct(FOOD_GTIN)).toEqual({ kind: "not-found" });
  });

  it("skips USDA without a key, and that doesn't count as a failure", async () => {
    vi.stubEnv("USDA_FDC_API_KEY", "");
    stubFetch({});
    expect(await lookUpExternalProduct(FOOD_GTIN)).toEqual({ kind: "not-found" });
    expect(calls).toEqual(["off", "upc"]);
  });

  it("skips a capped provider and fails if nobody finds it", async () => {
    capped.add("OPEN_FOOD_FACTS");
    stubFetch({});
    const result = await lookUpExternalProduct(FOOD_GTIN);
    expect(calls).toEqual(["usda", "upc"]);
    expect(result).toEqual({ kind: "failed", failures: [{ source: "OPEN_FOOD_FACTS", reason: "capped" }] });
  });

  it("still finds the item after a capped provider", async () => {
    capped.add("OPEN_FOOD_FACTS");
    stubFetch({ upc: upcFound });
    expect(await lookUpExternalProduct(FOOD_GTIN)).toMatchObject({ kind: "found", source: "UPCITEMDB" });
  });

  it("skips a provider that errors and moves on", async () => {
    stubFetch({ off: "throw", usda: { status: 500 }, upc: upcFound });
    expect(await lookUpExternalProduct(FOOD_GTIN)).toMatchObject({ kind: "found", source: "UPCITEMDB" });
  });

  it("fails when a provider errored and nobody found it", async () => {
    stubFetch({ usda: { status: 503 } });
    expect(await lookUpExternalProduct(FOOD_GTIN)).toEqual({
      kind: "failed",
      failures: [{ source: "USDA_FDC", reason: "error" }],
    });
  });

  it("keeps the whole chain inside one time budget", async () => {
    stubFetch({ fda: "hang", off: "hang", usda: "hang", upc: "hang" });
    const started = Date.now();
    const result = await lookUpExternalProduct(DRUG_GTIN);
    const elapsed = Date.now() - started;

    // fda times out at 200 ms, off at the 300 ms budget; usda and upc are never called.
    expect(calls).toEqual(["fda", "off"]);
    expect(elapsed).toBeLessThan(600);
    expect(result).toEqual({
      kind: "failed",
      failures: [
        { source: "OPENFDA", reason: "error" },
        { source: "OPEN_FOOD_FACTS", reason: "error" },
        { source: "USDA_FDC", reason: "error" },
        { source: "UPCITEMDB", reason: "error" },
      ],
    });
  });
});
