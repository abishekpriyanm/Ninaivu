import { connection } from "next/server";

/** Liveness for Docker / Railway. No auth, no database. */
export async function GET() {
  await connection();
  return Response.json({ ok: true });
}
