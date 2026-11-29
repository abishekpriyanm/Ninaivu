import { requireMember } from "@/server/auth";
import * as errands from "@/server/errands";
import { routeError } from "@/server/http";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { actor } = await requireMember();
    const reminder = await errands.complete(id, actor);
    return Response.json({ reminder });
  } catch (err) {
    return routeError(err);
  }
}
