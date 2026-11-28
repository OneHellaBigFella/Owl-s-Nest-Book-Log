"use client";
import { useData } from "@/lib/client/data";

export default function HomePage() {
  const { data, loading } = useData();
  if (loading) return <p className="text-muted">Opening your shelf…</p>;
  return (
    <div>
      <h1 className="text-4xl font-semibold">Home</h1>
      <p className="mt-2 text-muted">{data?.books.length ?? 0} books in your Sheet.</p>
    </div>
  );
}
