import { demoLogIn, demoLogInSchema } from "@/server/auth";
import { parseJson, routeError } from "@/server/http";

export async function POST(req: Request) {
  try {
    const { memberId } = await parseJson(req, demoLogInSchema);
    const member = await demoLogIn(memberId);
    return Response.json({ member });
  } catch (err) {
    return routeError(err);
  }
}
