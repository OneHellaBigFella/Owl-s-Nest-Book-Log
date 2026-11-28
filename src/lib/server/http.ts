import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { COOKIE_NAME, isValidSession } from "../auth/config";
import { OpError } from "../ops";
import { ConflictError, NotFoundError } from "../sheets/store";

export async function isAuthed(): Promise<boolean> {
  return isValidSession((await cookies()).get(COOKIE_NAME)?.value);
}

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Map any error to a friendly JSON response. */
export function errorResponse(e: unknown) {
  if (e instanceof ZodError)
    return json({ error: e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "), code: "invalid" }, 400);
  if (e instanceof OpError) return json({ error: e.message, code: e.code }, e.status);
  if (e instanceof ConflictError)
    return json(
      { error: `This changed in the Sheet while you were editing (${e.fields.join(", ")}). Reloaded the latest version.`, code: "conflict" },
      409,
    );
  if (e instanceof NotFoundError) return json({ error: e.message, code: "not_found" }, 404);
  const g = e as { code?: number | string; status?: number; message?: string };
  const status = Number(g.status ?? g.code);
  if (status === 429)
    return json({ error: "Google Sheets is rate-limiting us. Try again in a minute.", code: "quota" }, 429);
  if (status === 403 || status === 404)
    return json(
      {
        error: `Can't open the Sheet. Make sure SHEET_ID is right and the Sheet is shared with ${process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? "the service account"} as Editor.`,
        code: "sheet_access",
      },
      502,
    );
  console.error(e);
  return json({ error: g.message ?? "Something went wrong.", code: "server" }, 500);
}

export function unauthorized() {
  return json({ error: "Not signed in", code: "unauthorized" }, 401);
}
