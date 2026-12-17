import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanProduct } from "@/lib/products/lookup/lookup-external-product";
import { openFda, packageSize } from "@/lib/products/lookup/openfda";
import { openFoodFacts } from "@/lib/products/lookup/open-food-facts";
import { upcItemDb } from "@/lib/products/lookup/upcitemdb";
import { usdaFdc } from "@/lib/products/lookup/usda-fdc";

const signal = new AbortController().signal;
let requested: string[] = [];

function reply(status: number, body: unknown) {
  requested = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      requested.push(url);
      return new Response(JSON.stringify(body), { status });
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("openFDA", () => {
  const drug = {
    results: [
      {
        brand_name: "Tylenol Extra Strength",
        labeler_name: "Kenvue Brands LLC",
        packaging: [
          { package_ndc: "50580-937-01", description: "12 VIAL in 1 PACKAGE (50580-937-01)  / 10 TABLET in 1 VIAL" },
          {
            package_ndc: "50580-937-06",
            description: "1 BOTTLE in 1 CARTON (50580-937-06)  / 24 TABLET, FILM COATED in 1 BOTTLE",
          },
        ],
      },
    ],
  };

  it("applies only to 003 GTINs", () => {
    expect(openFda.appliesTo?.("00350580937063")).toBe(true);
    expect(openFda.appliesTo?.("00012345678905")).toBe(false);
  });

  it("maps brand, labeler and the matching package size", async () => {
    vi.stubEnv("OPENFDA_API_KEY", "abc");
    reply(200, drug);
    const result = await openFda.lookUp("00350580937063", signal);
    expect(result).toEqual({
      kind: "found",
      product: { name: "Tylenol Extra Strength", brand: "Kenvue Brands LLC", size: "24 TABLET, FILM COATED", imageUrl: "" },
    });
    const url = new URL(requested[0]);
    expect(url.searchParams.get("search")).toBe('openfda.upc:"0350580937063"');
    expect(url.searchParams.get("api_key")).toBe("abc");
  });

  it("leaves size empty when no package matches", () => {
    expect(packageSize(drug.results[0].packaging, "00399999999999")).toBe("");
  });

  it("treats 404 as not found", async () => {
    reply(404, { error: { code: "NOT_FOUND" } });
    expect(await openFda.lookUp("00350580937063", signal)).toEqual({ kind: "not-found" });
  });
});

describe("Open Food Facts (universal)", () => {
  it("asks the universal endpoint and maps the beauty database", async () => {
    reply(200, {
      status: 1,
      product: {
        product_name: "Shampoo",
        brands: "Acme, Acme Group",
        quantity: "250 ml",
        image_front_url: "https://images.openbeautyfacts.org/images/products/1.jpg",
        product_type: "beauty",
      },
    });
    const result = await openFoodFacts.lookUp("03600523614295", signal);
    expect(requested[0]).toContain("/3600523614295?product_type=all");
    expect(result).toEqual({
      kind: "found",
      source: "OPEN_BEAUTY_FACTS",
      product: {
        name: "Shampoo",
        brand: "Acme",
        size: "250 ml",
        imageUrl: "https://images.openbeautyfacts.org/images/products/1.jpg",
      },
    });
  });

  it.each([
    ["food", "OPEN_FOOD_FACTS"],
    ["petfood", "OPEN_PET_FOOD_FACTS"],
    ["product", "OPEN_PRODUCTS_FACTS"],
  ])("maps product_type %s to %s", async (type, source) => {
    reply(200, { status: 1, product: { product_name: "X", product_type: type } });
    expect(await openFoodFacts.lookUp("03017620422003", signal)).toMatchObject({ source });
  });

  it("treats 404 and status 0 as not found", async () => {
    reply(404, { status: 0 });
    expect(await openFoodFacts.lookUp("03017620422003", signal)).toEqual({ kind: "not-found" });
    reply(200, { status: 0 });
    expect(await openFoodFacts.lookUp("03017620422003", signal)).toEqual({ kind: "not-found" });
  });
});

describe("USDA FoodData Central", () => {
  it("is disabled without a key", () => {
    vi.stubEnv("USDA_FDC_API_KEY", "");
    expect(usdaFdc.isEnabled?.()).toBe(false);
  });

  it("accepts only an exact barcode match", async () => {
    vi.stubEnv("USDA_FDC_API_KEY", "key");
    reply(200, {
      foods: [
        { description: "OTHER", gtinUpc: "00028400099999" },
        { description: ".75OZ DORITOS NACHO", brandName: "Doritos", brandOwner: "Pepsico Inc.", gtinUpc: "028400027540", packageWeight: null },
      ],
    });
    const result = await usdaFdc.lookUp("00028400027540", signal);
    expect(result).toEqual({
      kind: "found",
      product: { name: ".75OZ DORITOS NACHO", brand: "Doritos", size: "", imageUrl: "" },
    });
    const url = new URL(requested[0]);
    expect(url.searchParams.get("dataType")).toBe("Branded");
    expect(url.searchParams.get("query")).toBe(
      "gtinUpc:00028400027540 OR gtinUpc:0028400027540 OR gtinUpc:028400027540",
    );
  });

  it("is not found when only fuzzy matches come back", async () => {
    vi.stubEnv("USDA_FDC_API_KEY", "key");
    reply(200, { foods: [{ description: "OTHER", gtinUpc: "00028400099999" }] });
    expect(await usdaFdc.lookUp("00028400027540", signal)).toEqual({ kind: "not-found" });
  });
});

describe("UPCitemdb", () => {
  it("maps title, brand and size", async () => {
    reply(200, {
      code: "OK",
      total: 1,
      items: [{ title: "Pond Liner", brand: "DeWitt", size: "20 x 20", images: ["https://merchant.example.com/a.jpg"] }],
    });
    const result = await upcItemDb.lookUp("00000000000017", signal);
    expect(requested[0]).toContain("upc=000000000017");
    expect(result).toEqual({
      kind: "found",
      product: { name: "Pond Liner", brand: "DeWitt", size: "20 x 20", imageUrl: "https://merchant.example.com/a.jpg" },
    });
  });

  it("is not found with no items or an invalid code, and errors when rate limited", async () => {
    reply(200, { code: "OK", total: 0, items: [] });
    expect(await upcItemDb.lookUp("00000000000017", signal)).toEqual({ kind: "not-found" });
    reply(400, { code: "INVALID_UPC", message: "Not a valid UPC code." });
    expect(await upcItemDb.lookUp("00000000000017", signal)).toEqual({ kind: "not-found" });
    reply(400, { code: "INVALID_QUERY" });
    await expect(upcItemDb.lookUp("00000000000017", signal)).rejects.toThrow();
    reply(429, { code: "TOO_FAST" });
    await expect(upcItemDb.lookUp("00000000000017", signal)).rejects.toThrow();
  });
});

describe("cleanup", () => {
  it("trims, clips, drops digit-only names and filters images", () => {
    expect(
      cleanProduct({
        name: "  12345678  ",
        brand: "  B".padEnd(80, "x"),
        size: " 250 ml ",
        imageUrl: "https://merchant.example.com/a.jpg",
      }),
    ).toEqual({ name: "", brand: "B".padEnd(60, "x"), size: "250 ml", imageUrl: "" });
  });

  it.each(["openfoodfacts", "openbeautyfacts", "openpetfoodfacts", "openproductsfacts"])(
    "keeps images from %s",
    (site) => {
      const imageUrl = `https://images.${site}.org/images/products/1.jpg`;
      expect(cleanProduct({ name: "X", brand: "", size: "", imageUrl }).imageUrl).toBe(imageUrl);
    },
  );
});
