"use client";

import { Play } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";

export function HowItWorksVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  function start() {
    const video = videoRef.current;
    if (!video) return;
    setStarted(true);
    video.focus({ preventScroll: true });
    // If the browser refuses, its own controls are still there to start it.
    video.play().catch(() => {});
  }

  function reset() {
    setStarted(false);
    // Brings the poster back.
    videoRef.current?.load();
  }

  return (
    <div className="relative overflow-hidden rounded-2xl bg-muted shadow-xl ring-1 ring-foreground/10 focus-within:ring-3 focus-within:ring-ring/50">
      <video
        ref={videoRef}
        className="aspect-video w-full outline-none"
        src="/how-it-works.mp4"
        poster="/how-it-works-poster.jpg"
        width={1920}
        height={1080}
        preload="none"
        playsInline
        controls={started}
        tabIndex={started ? 0 : -1}
        onEnded={reset}
        aria-label="How ShelfWatch works"
        aria-describedby="how-it-works-summary"
      />
      <p id="how-it-works-summary" className="sr-only">
        A product stays on the shelf past its date because nobody remembered
        it. With ShelfWatch, you scan the barcode, pick the expiry date and
        choose how early to pull it. On the morning it&apos;s due, you get one
        text with what to pull. The app shows the list with a barcode for every
        item, and the whole team sees what&apos;s done and what&apos;s left.
      </p>
      {!started && (
        <div className="absolute inset-0 grid place-items-center">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={start}
            aria-label="Watch how it works, 50 seconds"
            className="size-14 rounded-full shadow-lg after:absolute after:inset-0 sm:size-20"
          >
            <Play
              className="size-6 fill-current sm:size-9"
              aria-hidden="true"
            />
          </Button>
        </div>
      )}
    </div>
  );
}
