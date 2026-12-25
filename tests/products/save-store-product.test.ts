import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { db } from "@/lib/db";
import { saveStoreProduct } from "@/lib/products/products";
import { updateStoreProduct } from "@/lib/products/store-products";

// Needs a migrated, disposable database in TEST_DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)("saveStoreProduct (database)", () => {
  const GTIN = "09999999999979";
  const STORES = ["Save product test store", "Save product other store"];
  const barcode = { gtin: GTIN, barcodeFormat: "EAN_13", barcodeValue: GTIN.slice(1) } as const;
  const input = (name: string) => ({ name, brand: "", size: "" });
  let storeId: string;
  let otherStoreId: string;

  async function clean() {
    await db.storeProduct.deleteMany({ where: { gtin: GTIN } });
    await db.product.deleteMany({ where: { gtin: GTIN } });
    await db.rateLimit.deleteMany({ where: { key: { startsWith: "product-save" } } });
    await db.store.deleteMany({ where: { name: { in: STORES } } });
  }

  beforeEach(async () => {
    await clean();
    storeId = (await db.store.create({ data: { name: STORES[0] } })).id;
    otherStoreId = (await db.store.create({ data: { name: STORES[1] } })).id;
  });

  afterAll(async () => {
    await clean();
    await db.$disconnect();
  });

  const save = (store: string, name: string) =>
    saveStoreProduct({ storeId: store, defaultLeadDays: 7 }, barcode, input(name));

  it("sets the first name but never renames", async () => {
    expect((await save(storeId, "Milk")).name).toBe("Milk");
    expect((await save(storeId, "Changed")).name).toBe("Milk");
  });

  it("never renames a product that uses the shared name", async () => {
    await db.product.create({
      data: { ...barcode, name: "Shared", lookupStatus: "FOUND", lookedUpAt: new Date() },
    });
    await save(storeId, "Shared");
    expect((await save(storeId, "Changed")).name).toBe("Shared");
  });

  it("keeps each store's name apart", async () => {
    await save(storeId, "Milk");
    expect((await save(otherStoreId, "Whole milk")).name).toBe("Whole milk");
    const edit = { gtin: GTIN, name: "Oat milk", itemNumber: "", aisle: "", section: "", shelf: "", leadDays: "" };
    await updateStoreProduct({ storeId: otherStoreId, userId: "u" }, edit);
    expect((await save(storeId, "x")).name).toBe("Milk");
  });
});
