"use client";
import { useState } from "react";
import { cn } from "@/lib/cn";
import type { Book } from "@/lib/models";

/** Deterministic warm palette for typographic placeholder tiles. */
const TILES = [
  ["#7a3b2e", "#f3dccb"], ["#2f4a43", "#dbe8df"], ["#3b3a5c", "#e1def2"], ["#8a6a2a", "#f6ead0"],
  ["#5a2d3f", "#f1d9e1"], ["#27474f", "#d6ecef"], ["#5b4a32", "#efe3cf"], ["#40503a", "#e3ecd9"],
];
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

type CoverBook = Pick<Book, "title" | "authors" | "cover_url" | "id">;

/** Real cover when we have one; otherwise (or if it fails to load) a typographic tile. */
export function Cover({ book, className, priority }: { book: CoverBook; className?: string; priority?: boolean }) {
  const [failed, setFailed] = useState(false);
  const showImg = book.cover_url && !failed;
  const [bg, fg] = TILES[hash(book.id || book.title) % TILES.length];
  return (
    <div className={cn("relative aspect-[2/3] overflow-hidden rounded-lg bg-surface-2 shadow-soft", className)}>
      {showImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={book.cover_url}
          alt={`Cover of ${book.title}`}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          onLoad={(e) => {
            // Open Library serves a 1x1 gif for unknown covers.
            if (e.currentTarget.naturalWidth <= 1) setFailed(true);
          }}
          className="size-full object-cover"
        />
      ) : (
        <div className="flex size-full flex-col justify-between p-[10%]" style={{ background: bg, color: fg }} role="img" aria-label={`Cover of ${book.title}`}>
          <span className="font-serif font-semibold leading-[1.1] [container-type:inline-size]" style={{ fontSize: "clamp(0.6rem, 14cqw, 1.5rem)" }}>
            <span className="line-clamp-5 [font-size:inherit]">{book.title}</span>
          </span>
          <span className="line-clamp-2 text-[0.55em] uppercase tracking-widest opacity-80" style={{ fontSize: "clamp(0.5rem, 0.7vw, 0.7rem)" }}>
            {book.authors.join(", ")}
          </span>
        </div>
      )}
    </div>
  );
}
