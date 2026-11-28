import { getSession } from "@/lib/server/store";
import { errorResponse, json, unauthorized } from "@/lib/server/http";

export async function GET() {
  try {
    const s = await getSession();
    if (!s) return unauthorized();
    return json({ ...(await s.repo.load()), user: s.user });
  } catch (e) {
    return errorResponse(e);
  }
}
