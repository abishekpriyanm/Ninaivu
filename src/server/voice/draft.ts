import { isLanguageCode, type LanguageCode } from "@/lib/languages";
import { getFamily } from "../auth";
import * as errands from "../errands";
import { errandDraftSchema, isCompleteDraft, type ErrandDraft, type MissingField } from "../errands";
import { AppError, ForbiddenError, NotFoundError } from "../errors";
import * as places from "../places";
import {
  RADIUS_DEFAULT_M,
  RADIUS_MAX_M,
  RADIUS_MIN_M,
  radiusSchema,
  type PlaceResolution,
  type PlaceSearchResult,
} from "../places";
import { speak, transcribe, type AudioInput } from "../sarvam";
import type { Actor } from "../types";
import {
  createDraft,
  deleteDraft,
  getDraft,
  MAX_CONFIRM_ATTEMPTS,
  updateDraft,
  type DraftEntry,
} from "./drafts";
import type { ConfirmResult, DraftResult, ReadBack } from "./types";
import { classifyAnswer, matchMember, understandErrand } from "./understand";

/** Step 6 — speak an errand and confirm it by voice. Drafts live in memory for DRAFT_TTL_MS. */

export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
export const MAX_RECORDING_MS = 25_000;
const TOP_CANDIDATES_READOUT = 3;

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/opus",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/aac",
  "audio/flac",
]);

/** Validates multipart "audio" field (<= 2 MB, <= 25 s when durationMs supplied, allowed audio MIME). */
export async function extractAudioFromForm(form: FormData): Promise<AudioInput> {
  const entry = form.get("audio");
  if (!entry || !(entry instanceof Blob)) {
    throw new AppError(400, "INVALID_INPUT", "Audio recording is required");
  }

  const rawType = entry.type.trim();
  const baseMime = rawType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ALLOWED_AUDIO_MIMES.has(baseMime)) {
    throw new AppError(400, "INVALID_INPUT", "Unsupported audio format");
  }

  if (entry.size <= 0) {
    throw new AppError(400, "INVALID_INPUT", "Audio recording is empty");
  }
  if (entry.size > MAX_AUDIO_BYTES) {
    throw new AppError(400, "INVALID_INPUT", "Audio recording exceeds 2 MB limit");
  }

  const rawDuration = form.get("durationMs");
  if (rawDuration !== null && rawDuration !== "") {
    const durationMs = typeof rawDuration === "string" ? Number(rawDuration) : Number.NaN;
    if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > MAX_RECORDING_MS) {
      throw new AppError(400, "INVALID_INPUT", "Recording must be 25 seconds or shorter");
    }
  }

  const data = new Uint8Array(await entry.arrayBuffer());
  if (data.byteLength <= 0 || data.byteLength > MAX_AUDIO_BYTES) {
    throw new AppError(400, "INVALID_INPUT", "Invalid audio recording size");
  }

  return { data, mime: rawType || baseMime };
}

type TemplateLang = "ta" | "hi" | "en";

function templateLang(code: LanguageCode): TemplateLang {
  if (code === "ta-IN") return "ta";
  if (code === "hi-IN") return "hi";
  return "en";
}

function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, "");
}

function formatRadiusSpeech(radiusM: number, lang: TemplateLang): string {
  if (radiusM >= 1000) {
    const km = formatNumber(radiusM / 1000);
    if (lang === "ta") return `${km} கிலோமீட்டர்`;
    if (lang === "hi") return `${km} किलोमीटर`;
    return `${km} km`;
  }
  if (lang === "ta") return `${radiusM} மீட்டர்`;
  if (lang === "hi") return `${radiusM} मीटर`;
  return `${radiusM} m`;
}

export function candidateLabel(candidate: PlaceSearchResult): string {
  const parts = candidate.displayName
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return candidate.name;
  if (parts.length === 1) return parts[0];
  if (parts[0].toLowerCase() === candidate.name.toLowerCase()) {
    return `${parts[0]}, ${parts[1]}`;
  }
  return `${candidate.name}, ${parts[0]}`;
}

function normalizeText(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function pickCandidateFromSpeech(
  transcript: string,
  placeQueryHint: string | undefined,
  candidates: readonly PlaceSearchResult[],
): PlaceSearchResult | null {
  const top = candidates.slice(0, TOP_CANDIDATES_READOUT);
  if (top.length === 0) return null;

  const text = normalizeText(transcript);
  const ordinalMatchers: RegExp[] = [
    /\b(?:1|one|first|1st|option\s*1|number\s*1)\b|முதல்|ஒன்று|ஒண்ணு|पहला|पहली|एक/i,
    /\b(?:2|two|second|2nd|option\s*2|number\s*2)\b|இரண்டாவது|ரெண்டாவது|இரண்டு|ரெண்டு|दूसरा|दूसरी|दो/i,
    /\b(?:3|three|third|3rd|option\s*3|number\s*3)\b|மூன்றாவது|மூணாவது|மூன்று|மூணு|तीसरा|तीसरी|तीन/i,
  ];
  const matchedIndices: number[] = [];
  for (let i = 0; i < top.length; i++) {
    if (ordinalMatchers[i]?.test(transcript) || ordinalMatchers[i]?.test(text)) {
      matchedIndices.push(i);
    }
  }
  if (matchedIndices.length === 1) {
    return top[matchedIndices[0]];
  }

  const probe = normalizeText(placeQueryHint || transcript);
  if (!probe) return null;
  const probeTokens = probe
    .split(/[\s,./-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);

  const candidateMatches = top.filter((candidate) => {
    const parts = candidate.displayName
      .split(",")
      .map((p) => normalizeText(p))
      .filter(Boolean);
    const shortName = normalizeText(candidate.name);
    // Match against secondary parts first (e.g. city/district), or short name if distinct.
    const secondary = parts.filter((p) => p !== shortName);
    const haystacks = secondary.length > 0 ? secondary : parts;
    return haystacks.some((part) => probeTokens.some((tok) => part.includes(tok) || tok.includes(part)));
  });

  if (candidateMatches.length === 1) {
    return candidateMatches[0];
  }
  return null;
}

function buildReadBackText(opts: {
  draft: ErrandDraft;
  place: PlaceResolution;
  radiusM: number;
  selectedCandidateOsmId?: string;
  unclearPrefix?: boolean;
}): string {
  const { draft, place, radiusM, selectedCandidateOsmId, unclearPrefix } = opts;
  const lang = templateLang(draft.language);
  const taskMissing = draft.missing.includes("task") || !draft.task;
  const placeMissing = draft.missing.includes("place") || !draft.placeQuery;
  const taskText = lang === "en" ? draft.task : draft.taskOriginal || draft.task;

  let body: string;

  if (taskMissing && placeMissing) {
    if (lang === "ta") {
      body = "என்ன வேலை, எந்த இடம்னு புரியல. என்ன செய்யணும், எங்கேனு சொல்லுங்க?";
    } else if (lang === "hi") {
      body = "काम और जगह समझ नहीं आई। क्या करना है और किस जगह पर, बताइए?";
    } else {
      body = "I didn't catch the task or the place. What do you need, and where?";
    }
  } else if (taskMissing) {
    const placeLabel =
      place.kind === "family"
        ? place.place.name
        : place.kind === "candidates" && place.candidates.length > 0
          ? candidateLabel(place.candidates[0])
          : draft.placeQuery;
    if (lang === "ta") {
      body = `${placeLabel} புரிஞ்சது. அங்கே என்ன செய்யணும்னு சொல்லுங்க?`;
    } else if (lang === "hi") {
      body = `${placeLabel} समझ आ गया। वहाँ क्या काम करना है, बताइए?`;
    } else {
      body = `Got ${placeLabel}. What should the reminder say to do there?`;
    }
  } else if (placeMissing) {
    if (lang === "ta") {
      body = `${taskText} புரிஞ்சது. இது எந்த இடத்துக்கு?`;
    } else if (lang === "hi") {
      body = `${taskText} समझ आ गया। यह किस जगह के लिए है?`;
    } else {
      body = `Got it — ${taskText}. Which place is this for?`;
    }
  } else if (place.kind === "none") {
    if (lang === "ta") {
      body = `${draft.placeQuery} என்ற இடம் கிடைக்கவில்லை. ${taskText} எந்த இடத்துக்குனு மறுபடி சொல்லுங்க?`;
    } else if (lang === "hi") {
      body = `${draft.placeQuery} जगह नहीं मिली। ${taskText} किस जगह के लिए रखना है, फिर से बताइए?`;
    } else {
      body = `I couldn't find ${draft.placeQuery}. Which place should I use to remind about ${taskText}?`;
    }
  } else if (place.kind === "candidates" && place.candidates.length > 1 && !selectedCandidateOsmId) {
    const top = place.candidates.slice(0, TOP_CANDIDATES_READOUT);
    const numberedList = top.map((c, idx) => `${idx + 1}. ${candidateLabel(c)}`).join(", ");
    if (lang === "ta") {
      body = `${top.length} இடங்கள் கிடைத்தன: ${numberedList}. எது வேண்டும்?`;
    } else if (lang === "hi") {
      body = `${top.length} जगहें मिली हैं: ${numberedList}। कौन-सी चुननी है?`;
    } else {
      body = `I found ${top.length} places for ${draft.placeQuery}: ${numberedList}. Which one?`;
    }
  } else {
    const chosenCandidate =
      place.kind === "candidates"
        ? place.candidates.find((c) => c.osmId === selectedCandidateOsmId) ?? place.candidates[0]
        : null;
    const placeLabel = place.kind === "family" ? place.place.name : chosenCandidate ? candidateLabel(chosenCandidate) : draft.placeQuery;
    const dist = formatRadiusSpeech(radiusM, lang);

    if (draft.assigneeName) {
      if (lang === "ta") {
        body = `${placeLabel}, ${dist} — ${draft.assigneeName} அங்கே போனால் ${taskText}னு நினைவூட்டும். சேமிக்கட்டுமா?`;
      } else if (lang === "hi") {
        body = `${placeLabel}, ${dist} — ${draft.assigneeName} वहाँ जाएँगे तो ${taskText} की याद दिलाई जाएगी। क्या इसे सेव कर दूँ?`;
      } else {
        body = `${placeLabel}, ${dist} — ${draft.assigneeName} gets reminded to ${draft.task} when nearby. Shall I save it?`;
      }
    } else if (lang === "ta") {
      body = `${placeLabel}, ${dist} — அங்கே யார் போனாலும் ${taskText}னு நினைவூட்டும். சேமிக்கட்டுமா?`;
    } else if (lang === "hi") {
      body = `${placeLabel}, ${dist} — जो भी वहाँ जाएगा उसे ${taskText} की याद दिलाई जाएगी। क्या इसे सेव कर दूँ?`;
    } else {
      body = `${placeLabel}, ${dist} — anyone going there gets reminded to ${draft.task}. Shall I save it?`;
    }
  }

  if (!unclearPrefix) return body;
  if (lang === "ta") return `மன்னிக்கவும், சரியா புரியல. ${body}`;
  if (lang === "hi") return `माफ़ कीजिए, ठीक से समझ नहीं आया। ${body}`;
  return `Sorry, I didn't catch that. ${body}`;
}

async function resolvePlaceSafe(familyId: string, placeQuery: string): Promise<PlaceResolution> {
  if (!placeQuery.trim()) return { kind: "none" };
  try {
    return await places.resolve(familyId, placeQuery);
  } catch (err) {
    if (err instanceof AppError && (err.code === "PLACES_SEARCH_TIMEOUT" || err.code === "PLACES_SEARCH_FAILED")) {
      return { kind: "none" };
    }
    throw err;
  }
}

function projectPlace(entry: Pick<DraftEntry, "place" | "radiusM" | "selectedCandidateOsmId">): PlaceResolution {
  if (entry.place.kind === "family") {
    return { kind: "family", place: { ...entry.place.place, radiusM: entry.radiusM } };
  }
  if (entry.place.kind === "candidates") {
    if (entry.selectedCandidateOsmId) {
      const chosen = entry.place.candidates.find((c) => c.osmId === entry.selectedCandidateOsmId);
      if (chosen) return { kind: "candidates", candidates: [chosen] };
    }
    return { kind: "candidates", candidates: entry.place.candidates };
  }
  return { kind: "none" };
}

function isReadyToSave(entry: Pick<DraftEntry, "draft" | "place" | "selectedCandidateOsmId">): boolean {
  if (!isCompleteDraft(entry.draft)) return false;
  if (entry.place.kind === "family") return true;
  if (entry.place.kind === "candidates") {
    return entry.place.candidates.length === 1 || Boolean(entry.selectedCandidateOsmId);
  }
  return false;
}

function clampRadiusM(raw: number): number {
  return radiusSchema.parse(Math.min(RADIUS_MAX_M, Math.max(RADIUS_MIN_M, Math.round(raw))));
}

function requireOwnedDraft(draftId: string, by: Actor): DraftEntry {
  const entry = getDraft(draftId);
  if (!entry || entry.familyId !== by.familyId) {
    throw new NotFoundError("Draft");
  }
  if (entry.memberId !== by.memberId) {
    throw new ForbiddenError("This draft belongs to another family member");
  }
  return entry;
}

async function loadFamilyContext(by: Actor) {
  const [family, familyPlaces] = await Promise.all([getFamily(by.familyId), places.list(by.familyId)]);
  const actorMember = family.members.find((m) => m.id === by.memberId);
  if (!actorMember) {
    throw new ForbiddenError("Member does not belong to this family");
  }
  return { family, familyPlaces, actorMember };
}

async function speakReadBack(
  entry: Pick<DraftEntry, "draft" | "place" | "radiusM" | "selectedCandidateOsmId">,
  unclearPrefix = false,
): Promise<ReadBack> {
  const text = buildReadBackText({
    draft: entry.draft,
    place: entry.place,
    radiusM: entry.radiusM,
    selectedCandidateOsmId: entry.selectedCandidateOsmId,
    unclearPrefix,
  });
  const audio = await speak(text, entry.draft.language);
  return { text, audio };
}

/** Transcribes audio, extracts ErrandDraft, resolves place, speaks read-back, and stores draft in memory. */
export async function draftFromAudio(by: Actor, audio: AudioInput): Promise<DraftResult> {
  const { family, familyPlaces, actorMember } = await loadFamilyContext(by);
  const stt = await transcribe(audio);

  const fallbackLanguage: LanguageCode = isLanguageCode(stt.languageCode)
    ? stt.languageCode
    : isLanguageCode(actorMember.language)
      ? actorMember.language
      : "en-IN";

  const draft: ErrandDraft = stt.transcript
    ? await understandErrand(stt.transcript, stt.languageCode, {
        memberNames: family.members.map((m) => m.name),
        placeNames: familyPlaces.map((p) => p.name),
      })
    : errandDraftSchema.parse({
        task: "",
        taskOriginal: "",
        placeQuery: "",
        assigneeName: null,
        language: fallbackLanguage,
        missing: ["task", "place"],
      });

  const place = draft.missing.includes("place")
    ? ({ kind: "none" } as const)
    : await resolvePlaceSafe(by.familyId, draft.placeQuery);

  const radiusM = place.kind === "family" ? place.place.radiusM : RADIUS_DEFAULT_M;

  const entry = createDraft({
    familyId: by.familyId,
    memberId: by.memberId,
    transcript: stt.transcript,
    draft,
    place,
    radiusM,
    radiusOverridden: false,
  });

  const readBack = await speakReadBack(entry);

  return {
    draftId: entry.draftId,
    transcript: stt.transcript,
    draft: entry.draft,
    place: projectPlace(entry),
    readBack,
  };
}

function applyDraftEdits(
  current: ErrandDraft,
  changes: { task?: string; placeQuery?: string; assigneeName?: string | null },
): ErrandDraft {
  const nextTask = changes.task !== undefined ? changes.task.trim().slice(0, 200) : current.task;
  const nextTaskOriginal =
    changes.task !== undefined ? changes.task.trim().slice(0, 500) : current.taskOriginal;
  const nextPlaceQuery =
    changes.placeQuery !== undefined ? changes.placeQuery.trim().slice(0, 200) : current.placeQuery;
  const nextAssignee = changes.assigneeName !== undefined ? changes.assigneeName : current.assigneeName;

  const missing: MissingField[] = [];
  if (!nextTask || !nextTaskOriginal) missing.push("task");
  if (!nextPlaceQuery) missing.push("place");

  return errandDraftSchema.parse({
    task: missing.includes("task") ? "" : nextTask,
    taskOriginal: missing.includes("task") ? "" : nextTaskOriginal,
    placeQuery: missing.includes("place") ? "" : nextPlaceQuery,
    assigneeName: nextAssignee,
    language: current.language,
    missing,
  });
}

async function resolveSavedPlaceId(by: Actor, entry: DraftEntry): Promise<string> {
  if (entry.place.kind === "family") {
    if (entry.radiusOverridden && entry.radiusM !== entry.place.place.radiusM) {
      const updated = await places.save(by.familyId, {
        name: entry.place.place.name,
        lat: entry.place.place.lat,
        lng: entry.place.place.lng,
        radiusM: entry.radiusM,
      });
      return updated.id;
    }
    return entry.place.place.id;
  }

  if (entry.place.kind === "candidates" && entry.place.candidates.length > 0) {
    const candidate =
      (entry.selectedCandidateOsmId
        ? entry.place.candidates.find((c) => c.osmId === entry.selectedCandidateOsmId)
        : undefined) ?? entry.place.candidates[0];
    const saved = await places.save(by.familyId, {
      name: candidate.name,
      lat: candidate.lat,
      lng: candidate.lng,
      radiusM: entry.radiusM,
    });
    return saved.id;
  }

  throw new AppError(400, "INVALID_INPUT", "Place could not be resolved");
}

/** Handles YES / NO / CHANGE / UNCLEAR confirmation replies for an active voice draft. */
export async function confirmFromAudio(by: Actor, draftId: string, audio: AudioInput): Promise<ConfirmResult> {
  const entry = requireOwnedDraft(draftId, by);
  const { family } = await loadFamilyContext(by);
  const memberNames = family.members.map((m) => m.name);

  const stt = await transcribe(audio);
  const answer = await classifyAnswer(stt.transcript, entry.draft, memberNames);

  if (answer.intent === "NO") {
    deleteDraft(draftId);
    return { kind: "cancelled", transcript: stt.transcript };
  }

  // Candidate disambiguation: when multiple Nominatim candidates were presented, check if the reply picks one.
  if (entry.place.kind === "candidates" && entry.place.candidates.length > 1 && !entry.selectedCandidateOsmId) {
    const chosen = pickCandidateFromSpeech(stt.transcript, answer.changes?.placeQuery, entry.place.candidates);
    if (chosen) {
      const nextDraft = applyDraftEdits(entry.draft, {
        task: answer.changes?.task,
        placeQuery: chosen.name,
        assigneeName: answer.changes?.assigneeName,
      });
      const nextRadius =
        answer.changes?.radiusM !== undefined ? clampRadiusM(answer.changes.radiusM) : entry.radiusM;
      const updatedEntry = updateDraft(draftId, {
        draft: nextDraft,
        place: { kind: "candidates", candidates: [chosen] },
        selectedCandidateOsmId: chosen.osmId,
        radiusM: nextRadius,
        radiusOverridden: entry.radiusOverridden || answer.changes?.radiusM !== undefined,
      });
      if (!updatedEntry) throw new NotFoundError("Draft");

      const readBack = await speakReadBack(updatedEntry);
      return {
        kind: "updated",
        draftId,
        transcript: stt.transcript,
        draft: updatedEntry.draft,
        place: projectPlace(updatedEntry),
        readBack,
      };
    }
  }

  if (answer.intent === "YES" && isReadyToSave(entry)) {
    const matchedName = entry.draft.assigneeName
      ? matchMember(entry.draft.assigneeName, memberNames)
      : null;
    const assignee = matchedName ? family.members.find((m) => m.name === matchedName) : undefined;
    const placeId = await resolveSavedPlaceId(by, entry);

    const reminder = await errands.create(
      {
        task: entry.draft.task,
        taskOriginal: entry.draft.taskOriginal,
        transcript: entry.transcript.slice(0, 2000) || undefined,
        placeId,
        assigneeId: assignee?.id ?? null,
        language: entry.draft.language,
      },
      by,
    );
    deleteDraft(draftId);
    return { kind: "saved", reminder, transcript: stt.transcript };
  }

  if (answer.intent === "CHANGE" && answer.changes) {
    const nextDraft = applyDraftEdits(entry.draft, {
      task: answer.changes.task,
      placeQuery: answer.changes.placeQuery,
      assigneeName: answer.changes.assigneeName,
    });

    const placeChanged = answer.changes.placeQuery !== undefined;
    const nextPlace = placeChanged
      ? await resolvePlaceSafe(by.familyId, nextDraft.placeQuery)
      : entry.place;

    const radiusChanged = answer.changes.radiusM !== undefined;
    const nextRadiusOverridden = entry.radiusOverridden || radiusChanged;
    const nextRadiusM = radiusChanged
      ? clampRadiusM(answer.changes.radiusM!)
      : placeChanged && nextPlace.kind === "family" && !entry.radiusOverridden
        ? nextPlace.place.radiusM
        : entry.radiusM;

    const nextCandidateId = placeChanged ? undefined : entry.selectedCandidateOsmId;
    const stillIncomplete =
      !isCompleteDraft(nextDraft) || nextPlace.kind === "none";

    const nextAttempts = stillIncomplete ? entry.attempts + 1 : entry.attempts;
    if (stillIncomplete && nextAttempts >= MAX_CONFIRM_ATTEMPTS) {
      deleteDraft(draftId);
      return { kind: "fallback", transcript: stt.transcript, draft: nextDraft };
    }

    const updatedEntry = updateDraft(draftId, {
      draft: nextDraft,
      place: nextPlace,
      radiusM: nextRadiusM,
      radiusOverridden: nextRadiusOverridden,
      selectedCandidateOsmId: nextCandidateId,
      attempts: nextAttempts,
    });
    if (!updatedEntry) throw new NotFoundError("Draft");

    const readBack = await speakReadBack(updatedEntry);
    return {
      kind: "updated",
      draftId,
      transcript: stt.transcript,
      draft: updatedEntry.draft,
      place: projectPlace(updatedEntry),
      readBack,
    };
  }

  // UNCLEAR, or YES when fields/candidates are still unresolved.
  const nextAttempts = entry.attempts + 1;
  if (nextAttempts >= MAX_CONFIRM_ATTEMPTS) {
    deleteDraft(draftId);
    return { kind: "fallback", transcript: stt.transcript, draft: entry.draft };
  }

  const updatedEntry = updateDraft(draftId, { attempts: nextAttempts });
  if (!updatedEntry) throw new NotFoundError("Draft");

  const readBack = await speakReadBack(updatedEntry, answer.intent === "UNCLEAR");
  return {
    kind: "updated",
    draftId,
    transcript: stt.transcript,
    draft: updatedEntry.draft,
    place: projectPlace(updatedEntry),
    readBack,
  };
}
