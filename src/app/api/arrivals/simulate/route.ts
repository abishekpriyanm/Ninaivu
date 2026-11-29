import * as arrivals from "@/server/arrivals";
import { simulateArrivalSchema } from "@/server/arrivals";
import { requireMember } from "@/server/auth";
import { parseJson, routeError } from "@/server/http";

export async function POST(req: Request) {
  try {
    const { actor } = await requireMember();
    const { placeId } = await parseJson(req, simulateArrivalSchema);
    const alerts = await arrivals.simulate(actor, placeId);
    return Response.json({ alerts });
  } catch (err) {
    return routeError(err);
  }
}
