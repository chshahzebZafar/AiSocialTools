"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * The homepage carousel: reviewed listings, each with the thing it is bad at.
 *
 * The limitation travels with the picture deliberately. A carousel of product
 * screenshots on a directory homepage is, everywhere else on the web, paid
 * promotion; keeping the criticism on the slide is what stops this one reading
 * that way, and it is the only version of this that matches what the method
 * section below it promises.
 *
 * Scroll-snap rather than a transform-based slider: it is a horizontal list of
 * links, so making it an actual scrollable list keeps keyboard focus, touch
 * momentum, and deep links working for free. The arrows scroll it; they are
 * not the only way to move it.
 *
 * Images are NOT run through next/image's optimizer. The upload pipeline
 * already stores WebP at <=1600x1200 and quality 72, so optimizing again
 * spends a Vercel transformation to redo work that is done - and on Hobby that
 * budget runs out at about 5,000 a month, after which new images 402 and the
 * carousel silently renders alt text. Served straight from the bucket under a
 * one-year cache instead.
 */

export interface CarouselItem {
  slug: string;
  name: string;
  category: string;
  limitation: string;
  checkedAt: string;
  image: { url: string; width: number; height: number; caption: string | null };
}

export function ReviewedCarousel({ items }: { items: CarouselItem[] }) {
  const rail = useRef<HTMLUListElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const sync = useCallback(() => {
    const el = rail.current;
    if (!el) return;
    setAtStart(el.scrollLeft < 8);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 8);
  }, []);

  const nudge = useCallback((dir: 1 | -1) => {
    const el = rail.current;
    if (!el) return;
    // One card plus its gap, read from the DOM so the two cannot drift apart.
    const card = el.querySelector("li");
    const step = card ? card.getBoundingClientRect().width + 16 : el.clientWidth * 0.8;
    el.scrollBy({ left: step * dir, behavior: "smooth" });
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="border-b border-zinc-200 dark:border-zinc-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-24">
        <div className="flex items-end justify-between gap-6 mb-8">
          <div className="max-w-2xl">
            <h2 className="text-3xl sm:text-4xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-3">
              What these tools actually look like
            </h2>
            <p className="text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Screenshots we took while reviewing them, each with the thing that review
              found it is bad at. Nobody paid to be in here.
            </p>
          </div>

          {/* Hidden from assistive tech: the list below is already reachable
              and scrollable without them. */}
          <div className="hidden sm:flex gap-2 flex-shrink-0" aria-hidden="true">
            <button
              onClick={() => nudge(-1)}
              disabled={atStart}
              aria-label="Scroll left"
              className="w-10 h-10 inline-flex items-center justify-center rounded-full border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:border-zinc-300 dark:hover:border-zinc-700 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => nudge(1)}
              disabled={atEnd}
              aria-label="Scroll right"
              className="w-10 h-10 inline-flex items-center justify-center rounded-full border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:border-zinc-300 dark:hover:border-zinc-700 disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <ul
          ref={rail}
          onScroll={sync}
          // Two deliberate choices here, both measured in Chrome rather than assumed:
          //
          // No `scroll-smooth`: CSS scroll-behavior:smooth and scroll snapping
          // fight each other. The snap engine cancels the animation and returns
          // to the starting point, so an arrow press moved the rail 13px and
          // sprang back. The arrows pass behavior:"smooth" to scrollBy anyway.
          //
          // `snap-proximity`, not `snap-mandatory`: under mandatory, BACKWARD
          // programmatic scrolling is refused outright - scrollBy, scrollTo and
          // scrollIntoView all left the rail pinned at the end, so the left
          // arrow did nothing while the right one worked. Proximity still snaps
          // a touch swipe to a card; it just does not veto the arrows.
          className="flex gap-4 overflow-x-auto snap-x snap-proximity pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((it) => (
            <li
              key={it.slug}
              className="snap-start flex-shrink-0 w-[85%] sm:w-[48%] lg:w-[31.5%]"
            >
              <Link
                href={`/ai-directory/${it.slug}`}
                className="group block h-full rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors"
              >
                <div className="relative aspect-[4/3] bg-zinc-100 dark:bg-zinc-900">
                  <Image
                    src={it.image.url}
                    alt={it.image.caption || `${it.name} interface`}
                    width={it.image.width}
                    height={it.image.height}
                    unoptimized
                    loading="lazy"
                    className="absolute inset-0 w-full h-full object-cover object-top"
                  />
                </div>

                <div className="p-5">
                  <h3 className="font-semibold text-zinc-950 dark:text-white leading-tight group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                    {it.name}
                  </h3>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-4">{it.category}</p>

                  <div className="pl-3.5 border-l-2 border-amber-400/70 dark:border-amber-500/50">
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-200 mb-0.5">
                      Where it falls short
                    </p>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {it.limitation}
                    </p>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
