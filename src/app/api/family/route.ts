import { connection } from "next/server";
import { createFamily, getFamily, newFamilySchema, requireAccount, requireMember } from "@/server/auth";
import { parseJson, routeError } from "@/server/http";

/** The current member (demo fallback for visitors) and their family. */
export async function GET() {
  await connection();
  try {
    const member = await requireMember();
    const family = await getFamily(member.familyId);
    const { id, familyId, name, email, language, isDemo } = member;
    return Response.json({ member: { id, familyId, name, email, language, isDemo }, family });
  } catch (err) {
    return routeError(err);
  }
}

/** Creates a family and moves the logged-in member into it. */
export async function POST(req: Request) {
  try {
    const member = await requireAccount();
    const input = await parseJson(req, newFamilySchema);
    const family = await createFamily(member.id, input);
    return Response.json({ family }, { status: 201 });
  } catch (err) {
    return routeError(err);
  }
}
