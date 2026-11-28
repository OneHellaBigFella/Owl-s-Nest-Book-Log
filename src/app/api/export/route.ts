import { getSession } from "@/lib/server/store";
import { errorResponse, unauthorized } from "@/lib/server/http";
import { BOOK_COLUMNS } from "@/lib/schema";

const csvCell = (v: unknown) => {
  const s = Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** GET /api/export (JSON of everything) or /api/export?format=csv (books). */
export async function GET(req: Request) {
  try {
    const s = await getSession();
    if (!s) return unauthorized();
    const data = await s.repo.load();
    const strip = <T extends object>(r: T) => {
      const { _row, _issues, ...rest } = r as T & { _row?: number; _issues?: unknown };
      void _row;
      void _issues;
      return rest;
    };
    const headers = { "Content-Disposition": `attachment; filename="shelf-export.${new URL(req.url).searchParams.get("format") === "csv" ? "csv" : "json"}"`, "Cache-Control": "no-store" };
    if (new URL(req.url).searchParams.get("format") === "csv") {
      const lines = [BOOK_COLUMNS.join(","), ...data.books.map((b) => BOOK_COLUMNS.map((c) => csvCell((b as unknown as Record<string, unknown>)[c])).join(","))];
      return new Response(lines.join("\n"), { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" } });
    }
    const { settings, ...rest } = data;
    return new Response(
      JSON.stringify({ exportedAt: new Date().toISOString(), books: data.books.map(strip), reads: rest.reads.map(strip), sessions: rest.sessions.map(strip), settings }, null, 2),
      { headers: { ...headers, "Content-Type": "application/json" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
