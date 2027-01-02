"use client";

import { Play } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Button } from "@/components/ui/button";

export function HowItWorksVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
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
    const video = videoRef.current;
    const hadFocus = document.activeElement === video;
    // The button must exist before it can take the focus back.
    flushSync(() => setStarted(false));
    // Brings the poster back.
    video?.load();
    if (hadFocus) buttonRef.current?.focus({ preventScroll: true });
  }

  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl bg-muted shadow-xl ring-1 ring-foreground/10 has-[video:focus-visible]:ring-4 has-[video:focus-visible]:ring-foreground">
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
        />
        {!started && (
          <div className="absolute inset-0 grid place-items-center">
            <Button
              ref={buttonRef}
              type="button"
              variant="secondary"
              size="icon"
              onClick={start}
              aria-label="Watch how it works, 50 seconds"
              className="size-12 rounded-full shadow-lg after:absolute after:inset-0 focus-visible:ring-4 focus-visible:ring-foreground sm:size-20"
            >
              <Play
                className="size-5 fill-current sm:size-9"
                aria-hidden="true"
              />
            </Button>
          </div>
        )}
      </div>
      <details className="mt-4">
        <summary className="w-fit cursor-pointer rounded-md py-2.5 text-base font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-foreground">
          Read the video transcript
        </summary>
        <div className="mt-2 max-w-2xl space-y-4 text-base text-muted-foreground">
          <p>
            Groceries stand on a shelf. A bottle of juice has a use-by date of
            January 7. The calendar turns to January 8 and the juice is
            expired.
          </p>
          <p className="text-foreground">
            “Every store has a product that stayed on the shelf one day too
            long. Nobody remembered the date.”
          </p>
          <p>
            A phone scans a milk barcode. The expiry date is set to January 22
            and “1 week” is chosen, so the pull date becomes January 15.
          </p>
          <p className="text-foreground">
            “With ShelfWatch, you don&apos;t have to remember. Scan the barcode
            and pick the expiry date. Choose how early to pull it, like one week
            before, and the app sets the pull date for you.”
          </p>
          <p>
            At 8:00 on January 15, a text arrives: “ShelfWatch: Good morning,
            Ranok! Your store Main St has 3 items to pull today: Milk, Yogurt,
            Eggs. 1 overdue.” It ends with a link to the list.
          </p>
          <p className="text-foreground">
            “Then, on the morning it&apos;s due, you get a text message. No app
            to keep checking. No reminders to set. Just one text that says there
            are items to pull today.”
          </p>
          <p>
            The app lists milk, yogurt and eggs, each with its barcode. A store
            scanner reads the milk barcode on the phone and shows 12 in stock,
            in aisle 7, cooler, shelf 2.
          </p>
          <p className="text-foreground">
            “Open the app and your list is right there, with a barcode for every
            item. Scan it with your store scanner to see more details, like
            where the item is in the store. Then pull it and check it off.”
          </p>
          <p>
            Three teammates&apos; phones show the same list. Milk, then yogurt,
            is checked off on all three.
          </p>
          <p className="text-foreground">
            “Your whole team sees the same list, so everyone knows what&apos;s
            done and what&apos;s left. ShelfWatch. It remembers the date, so you
            don&apos;t have to.”
          </p>
          <p>The ShelfWatch logo and the address shelfwatch.app.</p>
        </div>
      </details>
    </div>
  );
}
