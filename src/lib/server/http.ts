import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { OpError } from "../ops";
import { ConflictError, NotFoundError } from "../repo/errors";

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Map any error to a friendly JSON response. */
export function errorResponse(e: unknown) {
  if (e instanceof ZodError)
    return json({ error: e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "), code: "invalid" }, 400);
  if (e instanceof OpError) return json({ error: e.message, code: e.code }, e.status);
  if (e instanceof ConflictError)
    return json({ error: `This changed on another device while you were editing (${e.fields.join(", ")}). Reloaded the latest version.`, code: "conflict" }, 409);
  if (e instanceof NotFoundError) return json({ error: e.message, code: "not_found" }, 404);
  const g = e as { code?: number | string; status?: number; message?: string };
  if (g.code === "PGRST301" || g.code === "PGRST303" || g.status === 401)
    return json({ error: "Your session expired. Please sign in again.", code: "unauthorized" }, 401);
  if (g.code === "42P01" || g.code === "PGRST205")
    return json({ error: "The database tables are missing. Run supabase/migrations/0001_shelf.sql in the Supabase SQL editor.", code: "db_setup" }, 503);
  if (g.code === "23503")
    return json({ error: "That book no longer exists.", code: "not_found" }, 404);
  console.error(e);
  return json({ error: "Something went wrong on our side. Please try again.", code: "server" }, 500);
}

export function unauthorized() {
  return json({ error: "Not signed in", code: "unauthorized" }, 401);
}

/** Tiny in-memory sliding-window limiter (per server instance; a guard against runaway clients, not a security boundary). */
const hits = new Map<string, number[]>();
export function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!);
  return recent.length > max;
}
