import Image from "next/image";

import { cn } from "@/lib/utils";

export function ProductImagePreview({ src, className }: { src: string; className?: string }) {
  return (
    <Image
      src={src}
      alt="Product photo from the product database"
      width={96}
      height={96}
      className={cn("size-24 rounded-lg border bg-muted object-contain", className)}
    />
  );
}
