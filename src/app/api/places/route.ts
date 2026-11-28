import { connection } from "next/server";
import { requireMember } from "@/server/auth";
import { parseJson, routeError } from "@/server/http";
import * as places from "@/server/places";

export async function GET() {
  await connection();
  try {
    const { actor } = await requireMember();
    const list = await places.list(actor.familyId);
    return Response.json({ places: list });
  } catch (err) {
    return routeError(err);
  }
}

export async function POST(req: Request) {
  try {
    const { actor } = await requireMember();
    const input = await parseJson(req, places.newPlaceSchema);
    const place = await places.save(actor.familyId, input);
    return Response.json({ place }, { status: 201 });
  } catch (err) {
    return routeError(err);
  }
}
