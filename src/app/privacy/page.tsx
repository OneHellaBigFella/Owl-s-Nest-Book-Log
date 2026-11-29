import Link from "next/link";

export const metadata = { title: "Privacy · Shelf" };

export default function Privacy() {
  return (
    <main className="mx-auto max-w-prose space-y-5 px-6 py-12 leading-relaxed">
      <Link href="/" className="text-sm text-accent underline">← Back</Link>
      <h1 className="text-4xl font-semibold">Privacy</h1>
      <p>Shelf is a personal reading tracker. Here is what it keeps and what it does with it.</p>
      <h2 className="text-2xl font-semibold">What we store</h2>
      <p>Your sign-in email (or Google account email), and the reading data you enter: books, reading dates, ratings, reviews, private notes, reading sessions and goals.</p>
      <h2 className="text-2xl font-semibold">Who can see it</h2>
      <p>Only you. Your data is protected by database-level access rules, so other signed-in people can’t read or change it. Shelf has no social features and doesn’t sell or share your data. Whoever runs this site can technically access its database.</p>
      <h2 className="text-2xl font-semibold">Third parties</h2>
      <p>Searching for a book sends your search text to Open Library. Cover images load from Open Library or archive.org. Sign-in and storage run on Supabase; Google sign-in is optional.</p>
      <h2 className="text-2xl font-semibold">Your control</h2>
      <p>On the Account page you can download all your data and permanently delete everything Shelf holds about you. Your sign-in account is managed by the Supabase project the site uses.</p>
    </main>
  );
}
