import { OpenLibraryError, looksLikeIsbn, searchOpenLibrary, type OLResult } from "@/lib/openlibrary";
import { getSession } from "@/lib/server/store";
import { json, rateLimited, unauthorized } from "@/lib/server/http";

const cache = new Map<string, { at: number; results: OLResult[] }>();
const TTL = 10 * 60_000;

export async function GET(req: Request) {
  const s = await getSession().catch(() => null);
  if (!s) return unauthorized();
  if (rateLimited(`ol:${s.user.id}`, 60, 60_000)) return json({ error: "Too many searches. Try again in a minute.", results: [] }, 429);
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 200);
  if (q.length < 2) return json({ results: [] });
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return json({ results: hit.results });
  try {
    const results = await searchOpenLibrary(looksLikeIsbn(q) ? { isbn: q } : { q });
    cache.set(key, { at: Date.now(), results });
    if (cache.size > 300) cache.delete(cache.keys().next().value!);
    return json({ results });
  } catch (e) {
    const msg = e instanceof OpenLibraryError ? e.message : "Open Library search failed";
    return json({ error: msg, results: [] }, 502);
  }
}
