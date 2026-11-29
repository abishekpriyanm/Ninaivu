import { logIn, logInSchema } from "@/server/auth";
import { parseJson, routeError } from "@/server/http";

export async function POST(req: Request) {
  try {
    const input = await parseJson(req, logInSchema);
    const member = await logIn(input);
    return Response.json({ member });
  } catch (err) {
    return routeError(err);
  }
}
