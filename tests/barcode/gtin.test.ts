import { describe, expect, it } from "vitest";

import { parseBarcode, parseScannedBarcode } from "@/lib/barcode/gtin";

describe("parseScannedBarcode", () => {
  it.each([
    ["0086600000251", "08662531"],
    ["0086600000688", "08666838"],
    ["0012000003455", "01234505"],
    ["0012100003454", "01234514"],
    ["0012200003453", "01234523"],
    ["0012300000451", "01234531"],
    ["0012340000053", "01234543"],
    ["0012345000058", "01234558"],
    ["0012345000065", "01234565"],
    ["0012345000096", "01234596"],
  ])("restores UPC-E %s to the printed %s", (expanded, printed) => {
    const expected = {
      ok: true,
      barcode: { gtin: `0${expanded}`, barcodeFormat: "UPC_E", barcodeValue: printed },
    };
    expect(parseScannedBarcode(expanded, "UPC_E")).toEqual(expected);
    expect(parseScannedBarcode(expanded.slice(1), "UPC_E")).toEqual(expected);
    expect(parseScannedBarcode(printed, "UPC_E")).toEqual(expected);
  });

  it("restores a UPC-A reported as EAN-13", () => {
    const expected = {
      ok: true,
      barcode: { gtin: "00036000291452", barcodeFormat: "UPC_A", barcodeValue: "036000291452" },
    };
    expect(parseScannedBarcode("0036000291452", "EAN_13")).toEqual(expected);
    expect(parseScannedBarcode("036000291452", "UPC_A")).toEqual(expected);
  });

  it.each([
    ["4006381333931", "EAN_13"],
    ["96385074", "EAN_8"],
  ] as const)("leaves %s (%s) as it is", (code, format) => {
    expect(parseScannedBarcode(code, format)).toEqual({
      ok: true,
      barcode: { gtin: code.padStart(14, "0"), barcodeFormat: format, barcodeValue: code },
    });
  });

  it("refuses a wrong check digit", () => {
    const refused = { ok: false, problem: "bad-check-digit" };
    expect(parseScannedBarcode("0086600000252", "UPC_E")).toEqual(refused);
    expect(parseScannedBarcode("0036000291453", "EAN_13")).toEqual(refused);
  });

  it("refuses a UPC-E number with no short form", () => {
    expect(parseScannedBarcode("0036000291452", "UPC_E").ok).toBe(false);
  });
});

describe("parseBarcode", () => {
  it("gives a typed UPC-E the same GTIN as the scan", () => {
    expect(parseBarcode("08662531")).toEqual(parseScannedBarcode("0086600000251", "UPC_E"));
  });
});
