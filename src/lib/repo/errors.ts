export class ConflictError extends Error {
  constructor(
    public tab: string,
    public id: string,
    public fields: string[],
  ) {
    super(`"${fields.join(", ")}" changed elsewhere since you loaded it`);
  }
}
export class NotFoundError extends Error {
  constructor(
    public tab: string,
    public id: string,
  ) {
    super(`${tab} ${id} not found (it may have been deleted on another device)`);
  }
}
export class DbError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

/** Plain-language message for anything that can go wrong talking to the database. */
export function friendlyError(e: unknown): string {
  if (e instanceof ConflictError) return `This changed on another device while you were editing (${e.fields.join(", ")}). Reloaded the latest version.`;
  if (e instanceof NotFoundError) return "That item no longer exists. It may have been deleted on another device.";
  const g = e as { code?: string; status?: number; message?: string };
  if (g.code === "42P01" || g.code === "PGRST205") return "The database tables are missing. Run supabase/shelf.sql in your Supabase SQL editor (see DEPLOY.md).";
  if (g.code === "PGRST301" || g.code === "PGRST303" || g.status === 401) return "Your session expired. Please sign in again.";
  if (g.code === "23503") return "That book no longer exists.";
  if (typeof g.message === "string" && /fetch|network|load failed/i.test(g.message)) return "You appear to be offline.";
  return "Something went wrong. Please try again.";
}
