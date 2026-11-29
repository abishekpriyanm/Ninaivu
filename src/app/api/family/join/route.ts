import { join, joinSchema, requireAccount } from "@/server/auth";
import { parseJson, routeError } from "@/server/http";

export async function POST(req: Request) {
  try {
    const member = await requireAccount();
    const { token } = await parseJson(req, joinSchema);
    const family = await join(token, member.id);
    return Response.json({ family });
  } catch (err) {
    return routeError(err);
  }
}
