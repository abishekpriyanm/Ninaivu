import { z } from "zod";
import { requireMember } from "@/server/auth";
import * as errands from "@/server/errands";
import { routeError } from "@/server/http";

const snoozeBodySchema = z.object({
  until: z.coerce.date().optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { actor } = await requireMember();

    const raw = await req.text();
    let until: Date | undefined;
    if (raw.trim() !== "") {
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        json = undefined;
      }
      const parsed = snoozeBodySchema.parse(json);
      until = parsed.until;
    }

    const reminder = await errands.snooze(id, actor, until);
    return Response.json({ reminder });
  } catch (err) {
    return routeError(err);
  }
}
