import { connection } from "next/server";
import { requireMember } from "@/server/auth";
import { routeError } from "@/server/http";
import { reminderSpeech } from "@/server/voice";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connection();
    const { id } = await params;
    const { actor } = await requireMember();
    const speech = await reminderSpeech(actor, id);
    return Response.json(speech);
  } catch (err) {
    return routeError(err);
  }
}
