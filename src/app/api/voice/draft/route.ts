import { requireMember } from "@/server/auth";
import { AppError } from "@/server/errors";
import { routeError } from "@/server/http";
import { draftFromAudio, extractAudioFromForm } from "@/server/voice/draft";

export async function POST(req: Request) {
  try {
    const { actor } = await requireMember();
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new AppError(400, "INVALID_INPUT", "Expected multipart form data");
    }
    const audio = await extractAudioFromForm(form);
    const result = await draftFromAudio(actor, audio);
    return Response.json(result);
  } catch (err) {
    return routeError(err);
  }
}
