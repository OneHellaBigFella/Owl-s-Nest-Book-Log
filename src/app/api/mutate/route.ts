import { opSchema, planOp, type PlanResult } from "@/lib/ops";
import { applyToTx, getSession } from "@/lib/server/store";
import { errorResponse, json, rateLimited, unauthorized } from "@/lib/server/http";
import { ConflictError } from "@/lib/repo/errors";

export async function POST(req: Request) {
  try {
    const s = await getSession();
    if (!s) return unauthorized();
    if (rateLimited(`mutate:${s.user.id}`, 300, 60_000)) return json({ error: "Slow down a little and try again.", code: "rate_limited" }, 429);
    const op = opSchema.parse(await req.json());
    const { data, result } = await s.repo.mutate((tx): PlanResult => {
      const plan = planOp(tx.data, op, new Date());
      applyToTx(tx, plan.changes);
      return plan;
    });
    return json({ data, undo: result.undo ?? null, message: result.message ?? null });
  } catch (e) {
    if (e instanceof ConflictError) {
      const res = errorResponse(e);
      const body = await res.json();
      const s = await getSession().catch(() => null);
      return json({ ...body, data: s ? await s.repo.load().catch(() => null) : null }, 409);
    }
    return errorResponse(e);
  }
}
