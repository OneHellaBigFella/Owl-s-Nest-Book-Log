import { opSchema, planOp, type PlanResult } from "@/lib/ops";
import { applyToTx, getStore } from "@/lib/server/store";
import { errorResponse, isAuthed, json, unauthorized } from "@/lib/server/http";
import { ConflictError } from "@/lib/sheets/store";

export async function POST(req: Request) {
  if (!(await isAuthed())) return unauthorized();
  const store = getStore();
  try {
    const op = opSchema.parse(await req.json());
    const { data, result } = await store.mutate((tx): PlanResult => {
      const plan = planOp(tx.data, op, new Date());
      applyToTx(tx, plan.changes);
      return plan;
    });
    return json({ data, undo: result.undo ?? null, message: result.message ?? null });
  } catch (e) {
    if (e instanceof ConflictError) {
      // Send the fresh data along so the client can show the latest version.
      const res = errorResponse(e);
      const body = await res.json();
      return json({ ...body, data: await store.load({ fresh: true }).catch(() => null) }, 409);
    }
    return errorResponse(e);
  }
}
