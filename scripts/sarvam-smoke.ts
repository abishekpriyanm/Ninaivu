/**
 * Live check of the Sarvam client against the real API (needs SARVAM_API_KEY in the environment or .env).
 *
 *   npx tsx scripts/sarvam-smoke.ts <audio-file> [lang-hint]       transcribe + understandErrand → ErrandDraft
 *   npx tsx scripts/sarvam-smoke.ts --tts "<text>" <lang> <out.wav>   text-to-speech → WAV file
 *
 * Uses the demo family's member and place names. Without a key it prints "SARVAM_API_KEY not set" and exits 1.
 */
import { readFile, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { isLanguageCode } from "../src/lib/languages";
import { DEMO_MEMBERS, DEMO_PLACES } from "../src/server/demo";
import { isSarvamEnabled, speak, transcribe } from "../src/server/sarvam";
import { understandErrand } from "../src/server/voice/understand";

const MIME: Record<string, string> = {
  ".wav": "audio/wav",
  ".webm": "audio/webm",
  ".ogg": "audio/ogg",
  ".opus": "audio/opus",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
};

function usage(): never {
  console.error('Usage:\n  npx tsx scripts/sarvam-smoke.ts <audio-file> [lang-hint]\n  npx tsx scripts/sarvam-smoke.ts --tts "<text>" <lang> <out.wav>');
  process.exit(2);
}

async function main() {
  try {
    process.loadEnvFile(".env");
  } catch {
    // no local .env — use the environment as is
  }
  if (!isSarvamEnabled()) {
    console.error("SARVAM_API_KEY not set");
    process.exit(1);
  }

  const args = process.argv.slice(2);
  if (args[0] === "--tts") {
    const [, text, lang, out] = args;
    if (!text || !out || !isLanguageCode(lang)) usage();
    const audio = await speak(text, lang);
    const bytes = Buffer.from(audio.base64, "base64");
    await writeFile(out, bytes);
    console.log(`wrote ${out} (${bytes.length} bytes, ${audio.mime})`);
    return;
  }

  const [file, hint] = args;
  if (!file) usage();
  const data = new Uint8Array(await readFile(file));
  const mime = MIME[extname(file).toLowerCase()] ?? "application/octet-stream";

  let t = Date.now();
  const stt = await transcribe({ data, mime }, hint);
  console.log(`transcribe (${Date.now() - t} ms):`, stt);

  t = Date.now();
  const draft = await understandErrand(stt.transcript, stt.languageCode, {
    memberNames: DEMO_MEMBERS.map((m) => m.name),
    placeNames: DEMO_PLACES.map((p) => p.name),
  });
  console.log(`understandErrand (${Date.now() - t} ms):`);
  console.log(JSON.stringify(draft, null, 2));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
  process.exit(1);
});
