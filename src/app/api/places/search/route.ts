import { connection } from "next/server";
import { z } from "zod";
import { requireMember } from "@/server/auth";
import { routeError } from "@/server/http";
import * as places from "@/server/places";

const searchQuerySchema = z.object({
  q: z.string().trim().min(1, "Enter a place to search").max(200),
});

export async function GET(req: Request) {
  await connection();
  try {
    const { actor } = await requireMember();
    const { searchParams } = new URL(req.url);
    const { q } = searchQuerySchema.parse({ q: searchParams.get("q") ?? "" });
    const results = await places.search(actor.familyId, q);
    return Response.json({ results });
  } catch (err) {
    return routeError(err);
  }
}
