"use client";

import { useCallback, useRef, type Dispatch } from "react";

import { lookUpBarcodeAction } from "@/actions/scan.action";
import type { ScanFlowAction } from "@/components/scan/scan-flow-reducer";
import type { ParsedBarcode } from "@/lib/barcode/gtin";

const OFFLINE_MESSAGE = "We couldn't reach the server. Check your connection and try again.";
const PROVIDER_FAILED_MESSAGE = "The product database didn't answer in time.";

/** One server call: our database first, then the product databases. */
export function useBarcodeLookup(dispatch: Dispatch<ScanFlowAction>) {
  const lastLookupId = useRef(0);

  return useCallback(
    async (barcode: ParsedBarcode) => {
      const lookupId = ++lastLookupId.current;
      dispatch({ type: "LOOKUP_STARTED", lookupId, barcode });

      try {
        const result = await lookUpBarcodeAction({
          barcode: barcode.barcodeValue,
          format: barcode.barcodeFormat,
        });
        if (!result.ok) {
          dispatch({ type: "LOOKUP_FAILED", lookupId, message: result.error.message });
          return;
        }
        const data = result.data;
        if (data.kind === "known") {
          dispatch({ type: "PRODUCT_KNOWN", lookupId, result: data });
        } else if (data.kind === "needs-details") {
          dispatch({ type: "PRODUCT_UNKNOWN", lookupId, prefill: data.prefill });
        } else {
          dispatch({ type: "LOOKUP_FAILED", lookupId, message: PROVIDER_FAILED_MESSAGE });
        }
      } catch {
        dispatch({ type: "LOOKUP_FAILED", lookupId, message: OFFLINE_MESSAGE });
      }
    },
    [dispatch],
  );
}
