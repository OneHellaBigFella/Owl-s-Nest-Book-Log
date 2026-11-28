"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { Book } from "@/lib/models";

/** Deterministic warm palette for typographic placeholder tiles. */
const TILES = [
  ["#7a3b2e", "#f3dccb"], ["#2f4a43", "#dbe8df"], ["#3b3a5c", "#e1def2"], ["#8a6a2a", "#f6ead0"],
  ["#5a2d3f", "#f1d9e1"], ["#27474f", "#d6ecef"], ["#5b4a32", "#efe3cf"], ["#40503a", "#e3ecd9"],
];
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

type CoverBook = Pick<Book, "title" | "authors" | "cover_url" | "id">;

/**
 * The typographic tile is always drawn; a real cover fades in over it once it has loaded.
 * So there is never an empty box while a cover is slow, and a missing or broken cover simply
 * leaves the tile (Open Library also serves a 1×1 image for unknown covers, treated as missing).
 */
export function Cover({ book, className, priority }: { book: CoverBook; className?: string; priority?: boolean }) {
  const [loaded, setLoaded] = useState<string | null>(null);
  const img = useRef<HTMLImageElement>(null);
  const url = book.cover_url;
  // A cover may finish loading before React attaches onLoad (cache, hydration), so check on mount too.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth > 1) setLoaded(url);
  }, [url]);
  const [bg, fg] = TILES[hash(book.id || book.title) % TILES.length];
  return (
    <div className={cn("relative aspect-[2/3] overflow-hidden rounded-lg bg-surface-2 shadow-soft", className)}>
      <div className="flex size-full flex-col justify-between p-[9%]" style={{ background: bg, color: fg, containerType: "inline-size" }} role="img" aria-label={`Cover of ${book.title}`}>
        <span className="line-clamp-6 font-serif font-semibold leading-[1.08]" style={{ fontSize: "clamp(0.65rem, 14cqw, 1.7rem)", overflowWrap: "anywhere", hyphens: "auto" }} lang="en">
          {book.title}
        </span>
        <span className="line-clamp-2 uppercase tracking-widest opacity-80" style={{ fontSize: "clamp(0.45rem, 5cqw, 0.7rem)", overflowWrap: "anywhere" }}>
          {book.authors.join(", ")}
        </span>
      </div>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={img}
          src={url}
          alt=""
          aria-hidden
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(e) => e.currentTarget.naturalWidth > 1 && setLoaded(url)}
          className={cn("absolute inset-0 size-full object-cover transition-opacity duration-300", loaded === url ? "opacity-100" : "opacity-0")}
        />
      )}
    </div>
  );
}
