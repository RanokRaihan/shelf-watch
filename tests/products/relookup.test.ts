import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/lib/db";
import type { ExternalLookup } from "@/lib/products/lookup/lookup-external-product";
import { isRelookupDue, relookUpProduct } from "@/lib/products/relookup";

const DAY = 24 * 60 * 60 * 1000;
const OLD = new Date(Date.now() - 40 * DAY);

const found = (name: string): ExternalLookup => ({
  kind: "found",
  source: "UPCITEMDB",
  product: { name, brand: "Provider brand", size: "12 oz", imageUrl: "" },
});
const notFound: ExternalLookup = { kind: "not-found" };
const failed: ExternalLookup = { kind: "failed", failures: [{ source: "UPCITEMDB", reason: "error" }] };

describe("isRelookupDue", () => {
  it("is due only for old NOT_FOUND and FAILED rows", () => {
    const fresh = new Date(Date.now() - 2 * DAY);
    expect(isRelookupDue({ gtin: "1", lookupStatus: "NOT_FOUND", lookedUpAt: OLD })).toBe(true);
    expect(isRelookupDue({ gtin: "1", lookupStatus: "FAILED", lookedUpAt: OLD })).toBe(true);
    expect(isRelookupDue({ gtin: "1", lookupStatus: "NOT_FOUND", lookedUpAt: fresh })).toBe(false);
    expect(isRelookupDue({ gtin: "1", lookupStatus: "FOUND", lookedUpAt: OLD })).toBe(false);
  });
});

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("relookUpProduct (database)", () => {
  const GTIN = "09999999999993";
  let storeId: string;

  async function seed(data: { lookupStatus: "NOT_FOUND" | "FAILED" | "FOUND"; name?: string; brand?: string; size?: string }) {
    return db.product.create({
      data: {
        gtin: GTIN,
        barcodeFormat: "EAN_13",
        barcodeValue: GTIN.slice(1),
        lookedUpAt: OLD,
        ...data,
      },
      select: { gtin: true, lookupStatus: true, lookedUpAt: true },
    });
  }

  const read = () => db.product.findUniqueOrThrow({ where: { gtin: GTIN } });

  beforeEach(async () => {
    await db.storeProduct.deleteMany({ where: { gtin: GTIN } });
    await db.product.deleteMany({ where: { gtin: GTIN } });
    storeId ??= (await db.store.create({ data: { name: "Relookup test store" } })).id;
  });

  afterAll(async () => {
    await db.storeProduct.deleteMany({ where: { gtin: GTIN } });
    await db.product.deleteMany({ where: { gtin: GTIN } });
    if (storeId) await db.store.delete({ where: { id: storeId } });
    await db.$disconnect();
  });

  it("upgrades a NOT_FOUND row to FOUND", async () => {
    const row = await seed({ lookupStatus: "NOT_FOUND" });
    const result = await relookUpProduct(row, async () => found("Pond liner"));
    expect(result.outcome).toBe("upgraded");
    expect(await read()).toMatchObject({
      lookupStatus: "FOUND",
      source: "UPCITEMDB",
      name: "Pond liner",
      brand: "Provider brand",
      size: "12 oz",
      imageUrl: null,
      barcodeValue: GTIN.slice(1),
    });
    expect((await read()).lookedUpAt.getTime()).toBeGreaterThan(OLD.getTime());
  });

  it("replaces typed brand and size on a FAILED row", async () => {
    const row = await seed({ lookupStatus: "FAILED", brand: "Typed brand", size: "typed" });
    await relookUpProduct(row, async () => found("Real name"));
    expect(await read()).toMatchObject({ lookupStatus: "FOUND", brand: "Provider brand", size: "12 oz" });
  });

  it("never overwrites a FOUND row, even from a stale snapshot", async () => {
    const row = await seed({ lookupStatus: "FOUND", name: "Original" });
    const lookUp = vi.fn(async () => found("Hijack"));
    expect((await relookUpProduct(row, lookUp)).outcome).toBe("skipped");
    expect(await relookUpProduct({ ...row, lookupStatus: "NOT_FOUND" }, lookUp)).toMatchObject({ outcome: "skipped" });
    expect(await read()).toMatchObject({ lookupStatus: "FOUND", name: "Original", lookedUpAt: OLD });
  });

  it("only bumps lookedUpAt when no provider knows it", async () => {
    const row = await seed({ lookupStatus: "FAILED", brand: "Typed brand" });
    expect((await relookUpProduct(row, async () => notFound)).outcome).toBe("still-unknown");
    const after = await read();
    expect(after).toMatchObject({ lookupStatus: "FAILED", brand: "Typed brand", name: null });
    expect(after.lookedUpAt.getTime()).toBeGreaterThan(OLD.getTime());
  });

  it("leaves the row untouched when the lookup fails", async () => {
    const row = await seed({ lookupStatus: "NOT_FOUND" });
    expect((await relookUpProduct(row, async () => failed)).outcome).toBe("failed");
    expect(await read()).toMatchObject({ lookupStatus: "NOT_FOUND", lookedUpAt: OLD });
  });

  it("lets only one of two racing re-lookups write", async () => {
    const row = await seed({ lookupStatus: "NOT_FOUND" });
    const results = await Promise.all([
      relookUpProduct(row, async () => found("First")),
      relookUpProduct(row, async () => found("Second")),
    ]);
    expect(results.map((r) => r.outcome).sort()).toEqual(["skipped", "upgraded"]);
    const winner = results[0].outcome === "upgraded" ? "First" : "Second";
    expect((await read()).name).toBe(winner);
  });

  it("doesn't touch StoreProduct names", async () => {
    const row = await seed({ lookupStatus: "NOT_FOUND" });
    await db.storeProduct.create({ data: { storeId, gtin: GTIN, name: "Store's own name" } });
    await relookUpProduct(row, async () => found("Provider name"));
    const storeProduct = await db.storeProduct.findUniqueOrThrow({ where: { storeId_gtin: { storeId, gtin: GTIN } } });
    expect(storeProduct.name).toBe("Store's own name");
  });
});
