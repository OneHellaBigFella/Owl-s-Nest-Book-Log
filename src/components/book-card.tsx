"use client";
import Link from "next/link";
import { Star } from "lucide-react";
import { displayStatus } from "@/lib/domain/books";
import type { Book } from "@/lib/models";
import { Cover } from "./cover";
import { StatusPill } from "./book-bits";

export function BookTile({ book, priority }: { book: Book; priority?: boolean }) {
  return (
    <Link href={`/book?id=${book.id}`} className="group block rounded-2xl outline-offset-4">
      <Cover book={book} priority={priority} className="w-full transition-transform duration-300 group-hover:-translate-y-1 group-active:scale-[0.98]" />
      <p className="mt-2 line-clamp-2 text-sm font-medium leading-snug">{book.title}</p>
      <p className="line-clamp-1 text-xs text-muted">{book.authors.join(", ") || "Unknown author"}</p>
    </Link>
  );
}

export function BookRow({ book }: { book: Book }) {
  return (
    <Link href={`/book?id=${book.id}`} className="flex items-center gap-4 rounded-2xl p-2 transition-colors hover:bg-surface-2 active:bg-surface-2">
      <Cover book={book} className="w-12 shrink-0 rounded-md" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{book.title}</p>
        <p className="truncate text-sm text-muted">{book.authors.join(", ") || "Unknown author"}{book.pages ? ` · ${book.pages} pp` : ""}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <StatusPill status={displayStatus(book)} />
        {book.rating ? <span className="inline-flex items-center gap-1 text-xs text-muted"><Star className="size-3 fill-accent text-accent" />{book.rating}</span> : null}
      </div>
    </Link>
  );
}
