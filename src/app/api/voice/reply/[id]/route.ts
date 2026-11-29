import { requireMember } from "@/server/auth";
import { AppError } from "@/server/errors";
import { routeError } from "@/server/http";
import { MAX_RECORDING_MS, replyFromAudio } from "@/server/voice";

const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
/** Small margin above 25 s for MediaRecorder stop timer jitter. */
const MAX_DURATION_WITH_JITTER_MS = MAX_RECORDING_MS + 2_000;

function isAllowedAudioMime(mime: string): boolean {
  const base = mime.split(";")[0].trim().toLowerCase();
  if (!base) return true;
  return (
    base.startsWith("audio/") ||
    base === "video/webm" ||
    base === "video/mp4" ||
    base === "application/ogg" ||
    base === "application/octet-stream"
  );
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { actor } = await requireMember();

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new AppError(400, "INVALID_INPUT", "Expected multipart form data");
    }

    const entry = form.get("audio");
    if (!(entry instanceof Blob) || entry.size === 0) {
      throw new AppError(400, "INVALID_INPUT", "Audio recording is required");
    }
    if (entry.size > MAX_AUDIO_BYTES) {
      throw new AppError(413, "AUDIO_TOO_LARGE", "Audio recording must be 2 MB or smaller");
    }

    const durationRaw = form.get("durationMs");
    if (typeof durationRaw === "string" && durationRaw.trim() !== "") {
      const durationMs = Number(durationRaw);
      if (!Number.isFinite(durationMs) || durationMs < 0) {
        throw new AppError(400, "INVALID_INPUT", "Invalid recording duration");
      }
      if (durationMs > MAX_DURATION_WITH_JITTER_MS) {
        throw new AppError(400, "AUDIO_TOO_LONG", "Recording must be 25 seconds or shorter");
      }
    }

    const mime = entry.type.trim() || "audio/webm";
    if (!isAllowedAudioMime(mime)) {
      throw new AppError(400, "INVALID_INPUT", "Unsupported audio format");
    }

    const data = new Uint8Array(await entry.arrayBuffer());
    const result = await replyFromAudio(actor, id, { data, mime });
    return Response.json(result);
  } catch (err) {
    return routeError(err);
  }
}
