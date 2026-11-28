import { getSession } from "@/lib/server/store";
import { errorResponse, json, unauthorized } from "@/lib/server/http";
import { createAdminSupabase } from "@/lib/supabase/server";
import { devMode } from "@/lib/supabase/env";

/** DELETE /api/account  { confirm: "delete" }: permanently removes the account and all its data (rows cascade). */
export async function DELETE(req: Request) {
  try {
    const s = await getSession();
    if (!s) return unauthorized();
    if (devMode()) return json({ error: "Not available in local development mode.", code: "dev" }, 400);
    const body = (await req.json().catch(() => ({}))) as { confirm?: string };
    if (body.confirm !== "delete") return json({ error: 'Type "delete" to confirm.', code: "invalid" }, 400);
    const { error } = await createAdminSupabase().auth.admin.deleteUser(s.user.id);
    if (error) throw error;
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
