import { logOut } from "@/server/auth";
import { routeError } from "@/server/http";

export async function POST() {
  try {
    await logOut();
    return Response.json({ ok: true });
  } catch (err) {
    return routeError(err);
  }
}
