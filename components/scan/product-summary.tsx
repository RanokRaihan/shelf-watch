import { ProductImagePreview } from "@/components/scan/product-image-preview";

type ProductSummaryProps = {
  name: string;
  brand: string | null;
  size: string | null;
  imageUrl: string | null;
  barcodeValue: string;
};

export function ProductSummary({
  name,
  brand,
  size,
  imageUrl,
  barcodeValue,
}: ProductSummaryProps) {
  const details = [brand, size].filter(Boolean).join(" · ");

  return (
    <div className="flex items-center gap-3 rounded-lg bg-muted px-3 py-2">
      {imageUrl && (
        <ProductImagePreview
          src={imageUrl}
          className="size-16 shrink-0 bg-background"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-base font-medium wrap-break-word">{name}</p>
        {details && (
          <p className="text-sm text-muted-foreground wrap-break-word">
            {details}
          </p>
        )}
        <p className="font-mono text-sm tracking-wider text-muted-foreground">
          {barcodeValue}
        </p>
      </div>
    </div>
  );
}
