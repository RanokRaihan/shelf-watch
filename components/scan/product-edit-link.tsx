import { Flag, Pencil } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Managers edit the store's details; everyone else sends a suggestion to the manager.
export function ProductEditLink({ gtin, canEdit }: { gtin: string; canEdit: boolean }) {
  const Icon = canEdit ? Pencil : Flag;
  return (
    <Link
      href={canEdit ? `/manage/products/${gtin}?from=scan` : `/products/${gtin}/suggest`}
      className={cn(buttonVariants({ variant: "ghost" }), "-ml-3 h-12 self-start gap-2 px-3 text-base")}
    >
      <Icon aria-hidden="true" className="size-5" />
      {canEdit ? "Edit product" : "Suggest a fix"}
    </Link>
  );
}
