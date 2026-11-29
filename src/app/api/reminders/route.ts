import { connection } from "next/server";
import { requireMember } from "@/server/auth";
import * as errands from "@/server/errands";
import { newReminderSchema } from "@/server/errands";
import { parseJson, routeError } from "@/server/http";

export async function GET() {
  try {
    await connection();
    const { actor } = await requireMember();
    const reminders = await errands.list(actor.familyId);
    return Response.json({ reminders });
  } catch (err) {
    return routeError(err);
  }
}

export async function POST(req: Request) {
  try {
    const { actor } = await requireMember();
    const input = await parseJson(req, newReminderSchema);
    const reminder = await errands.create(input, actor);
    return Response.json({ reminder }, { status: 201 });
  } catch (err) {
    return routeError(err);
  }
}
