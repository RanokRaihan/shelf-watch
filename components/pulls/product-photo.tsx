import { X } from "lucide-react";
import Image from "next/image";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function ProductPhoto({ src, name }: { src: string; name: string }) {
  return (
    <Dialog>
      <DialogTrigger
        aria-label={`Enlarge photo of ${name}`}
        className="size-20 shrink-0 cursor-zoom-in rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Image
          src={src}
          alt=""
          width={80}
          height={80}
          className="size-20 rounded-lg border bg-muted object-contain"
        />
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="sm:max-w-lg">
        <div className="flex items-start justify-between gap-2">
          <DialogTitle className="min-w-0 py-3 leading-snug wrap-break-word">{name}</DialogTitle>
          <DialogClose
            render={<Button variant="ghost" size="icon" className="size-11 shrink-0" />}
          >
            <X aria-hidden="true" className="size-5" />
            <span className="sr-only">Close</span>
          </DialogClose>
        </div>
        <div className="relative h-[min(65svh,calc(100vw-4rem),30rem)] overflow-hidden rounded-lg bg-muted">
          <Image
            src={src}
            alt={name}
            fill
            sizes="(max-width: 640px) 100vw, 480px"
            className="object-contain"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
