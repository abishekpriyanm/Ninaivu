import { connection } from "next/server";
import { TTS_LANGUAGES } from "@/lib/languages";
import { isSarvamEnabled } from "@/server/sarvam";

/** `{ sarvamEnabled, languages }` for the key banner and the language picker. Never exposes the key. */
export async function GET() {
  await connection(); // read env at request time, not at build
  return Response.json({ sarvamEnabled: isSarvamEnabled(), languages: TTS_LANGUAGES });
}
