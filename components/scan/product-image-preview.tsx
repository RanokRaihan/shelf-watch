import Image from "next/image";

export function ProductImagePreview({ src }: { src: string }) {
  return (
    <Image
      src={src}
      alt="Product photo from the product database"
      width={96}
      height={96}
      className="size-24 rounded-lg border bg-muted object-contain"
    />
  );
}
