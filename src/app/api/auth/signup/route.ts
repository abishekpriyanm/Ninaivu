import { signUp, signUpSchema } from "@/server/auth";
import { parseJson, routeError } from "@/server/http";

export async function POST(req: Request) {
  try {
    const input = await parseJson(req, signUpSchema);
    const member = await signUp(input);
    return Response.json({ member }, { status: 201 });
  } catch (err) {
    return routeError(err);
  }
}
