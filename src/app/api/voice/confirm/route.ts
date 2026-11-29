import { z } from "zod";
import { requireMember } from "@/server/auth";
import { AppError } from "@/server/errors";
import { routeError } from "@/server/http";
import { confirmFromAudio, extractAudioFromForm } from "@/server/voice/draft";

const draftIdSchema = z.string().trim().min(1, "draftId is required");

export async function POST(req: Request) {
  try {
    const { actor } = await requireMember();
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new AppError(400, "INVALID_INPUT", "Expected multipart form data");
    }
    const draftId = draftIdSchema.parse(form.get("draftId"));
    const audio = await extractAudioFromForm(form);
    const result = await confirmFromAudio(actor, draftId, audio);
    return Response.json(result);
  } catch (err) {
    return routeError(err);
  }
}
