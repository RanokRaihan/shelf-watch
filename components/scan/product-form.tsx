"use client";

import { useForm } from "@tanstack/react-form";
import { Info } from "lucide-react";

import { createProductAction } from "@/actions/scan.action";
import { TextField } from "@/components/form/text-field";
import { ProductImagePreview } from "@/components/scan/product-image-preview";
import { SCREEN_BUTTON_CLASS, ScanScreen } from "@/components/scan/scan-screen";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldTitle } from "@/components/ui/field";
import type { ParsedBarcode } from "@/lib/barcode/gtin";
import { toFormErrors } from "@/lib/core/action-result";
import type {
  ProductPrefill,
  StoreProductDetails,
} from "@/lib/products/products";
import {
  PRODUCT_BRAND_MAX,
  PRODUCT_NAME_MAX,
  PRODUCT_SIZE_MAX,
  productFieldsSchema,
  type ProductFieldsValues,
} from "@/lib/validations/scan.validation";
import { callAction } from "@/lib/core/call-action";

type ProductFormProps = {
  barcode: ParsedBarcode;
  prefill: ProductPrefill;
  onSaved: (product: StoreProductDetails) => void;
  onRescan: () => void;
};

export function ProductForm({
  barcode,
  prefill,
  onSaved,
  onRescan,
}: ProductFormProps) {
  const defaultValues: ProductFieldsValues = {
    name: prefill.name,
    brand: prefill.brand,
    size: prefill.size,
  };
  const fromDatabase = prefill.origin === "provider";
  // Brand and size come from the product database; they can only be typed when nothing is saved yet.
  const editableDetails = prefill.origin === "manual";
  const readOnlyDetails = [prefill.brand, prefill.size]
    .filter(Boolean)
    .join(" · ");

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: productFieldsSchema,
      onSubmitAsync: async ({ value }) => {
        const result = await callAction(
          createProductAction({
            ...value,
            barcode: barcode.barcodeValue,
            format: barcode.barcodeFormat,
          }),
        );
        if (!result.ok) return toFormErrors(result);
        onSaved(result.data);
        return undefined;
      },
    },
  });

  return (
    <form
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
    >
      <ScanScreen
        title={fromDatabase ? "Check the product" : "New product"}
        description={
          fromDatabase
            ? undefined
            : editableDetails
              ? "We couldn't check the product database. Add its details."
              : "We don't know this product yet. Add its name."
        }
        actions={
          <>
            <form.Subscribe
              selector={(state) => ({
                formError: state.errorMap.onSubmit,
                isSubmitting: state.isSubmitting,
              })}
            >
              {({ formError, isSubmitting }) => (
                <>
                  {typeof formError === "string" && (
                    <FieldError className="w-full text-base">
                      {formError}
                    </FieldError>
                  )}
                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className={SCREEN_BUTTON_CLASS}
                  >
                    {isSubmitting ? "Saving…" : "Save product"}
                  </Button>
                </>
              )}
            </form.Subscribe>
            <Button
              type="button"
              variant="outline"
              onClick={onRescan}
              className={SCREEN_BUTTON_CLASS}
            >
              Rescan
            </Button>
          </>
        }
      >
        <Field>
          <FieldTitle>Barcode number</FieldTitle>
          <p className="font-mono text-xl tracking-wider">
            {barcode.barcodeValue}
          </p>
        </Field>
        {fromDatabase && (
          <p className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-base">
            <Info
              className="size-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            Check the name before saving. A change applies only to your store.
          </p>
        )}
        <form.Field name="name">
          {(field) => (
            <TextField
              field={field}
              label="Product name"
              required
              maxLength={PRODUCT_NAME_MAX}
              autoComplete="off"
            />
          )}
        </form.Field>
        {editableDetails ? (
          <>
            <form.Field name="brand">
              {(field) => (
                <TextField
                  field={field}
                  label="Brand (optional)"
                  maxLength={PRODUCT_BRAND_MAX}
                  autoComplete="off"
                />
              )}
            </form.Field>
            <form.Field name="size">
              {(field) => (
                <TextField
                  field={field}
                  label="Size (optional)"
                  placeholder="12 fl oz"
                  maxLength={PRODUCT_SIZE_MAX}
                  autoComplete="off"
                />
              )}
            </form.Field>
          </>
        ) : readOnlyDetails ? (
          <Field>
            <FieldTitle>Brand and size</FieldTitle>
            <p className="text-base wrap-break-word">{readOnlyDetails}</p>
          </Field>
        ) : null}
        {prefill.imageUrl ? (
          <Field>
            <FieldTitle>Image</FieldTitle>
            <ProductImagePreview src={prefill.imageUrl} />
          </Field>
        ) : null}
      </ScanScreen>
    </form>
  );
}
