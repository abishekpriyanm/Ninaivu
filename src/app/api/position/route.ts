import * as arrivals from "@/server/arrivals";
import { positionSchema } from "@/server/arrivals";
import { requireMember } from "@/server/auth";
import { parseJson, routeError } from "@/server/http";

export async function POST(req: Request) {
  try {
    const { actor } = await requireMember();
    const { lat, lng } = await parseJson(req, positionSchema);
    const alerts = await arrivals.check(actor, lat, lng);
    return Response.json({ alerts });
  } catch (err) {
    return routeError(err);
  }
}
