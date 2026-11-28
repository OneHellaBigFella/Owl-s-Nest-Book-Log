import { getStore } from "@/lib/server/store";
import { errorResponse, isAuthed, json, unauthorized } from "@/lib/server/http";

export async function GET(req: Request) {
  if (!(await isAuthed())) return unauthorized();
  try {
    const fresh = new URL(req.url).searchParams.get("fresh") === "1";
    return json(await getStore().load({ fresh }));
  } catch (e) {
    return errorResponse(e);
  }
}
