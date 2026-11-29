import { inviteLink, requestOrigin, requireAccount } from "@/server/auth";
import { routeError } from "@/server/http";

/** `{ url }` — the family's invite link, built on the public origin. */
export async function POST(req: Request) {
  try {
    const member = await requireAccount();
    const url = await inviteLink(member.familyId, requestOrigin(req));
    return Response.json({ url });
  } catch (err) {
    return routeError(err);
  }
}
