"use client";

import { ApiClientError, type PlaceItem, type ReminderItem } from "@/lib/api";
import type { LanguageCode } from "@/lib/languages";
import { audioFormData, MAX_RECORDING_MS, type Recording } from "@/lib/recorder";

export type VoiceErrandDraft = {
  task: string;
  taskOriginal: string;
  placeQuery: string;
  assigneeName: string | null;
  language: LanguageCode;
  missing: ("task" | "place")[];
};

export type PlaceSearchCandidate = {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  osmId: string;
};

export type VoicePlaceResolution =
  | { kind: "family"; place: PlaceItem }
  | { kind: "candidates"; candidates: PlaceSearchCandidate[] }
  | { kind: "none" };

export type VoiceReadBack = {
  text: string;
  audio: { base64: string; mime: string };
};

export type VoiceDraftResponse = {
  draftId: string;
  transcript: string;
  draft: VoiceErrandDraft;
  place: VoicePlaceResolution;
  readBack: VoiceReadBack;
};

export type VoiceConfirmResponse =
  | { kind: "saved"; reminder: ReminderItem; transcript: string }
  | {
      kind: "updated";
      draftId: string;
      transcript: string;
      draft: VoiceErrandDraft;
      place: VoicePlaceResolution;
      readBack: VoiceReadBack;
    }
  | { kind: "cancelled"; transcript: string }
  | { kind: "fallback"; transcript: string; draft: VoiceErrandDraft };

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof data.code === "string" ? data.code : "REQUEST_FAILED";
    const message = typeof data.message === "string" ? data.message : "Something went wrong";
    throw new ApiClientError(res.status, code, message, data);
  }
  return data as T;
}

export async function postVoiceDraft(recording: Recording): Promise<VoiceDraftResponse> {
  const durationMs = String(Math.min(recording.durationMs, MAX_RECORDING_MS));
  const body = audioFormData(recording, { durationMs });
  const res = await fetch("/api/voice/draft", {
    method: "POST",
    credentials: "same-origin",
    body,
    cache: "no-store",
  });
  return parseJsonOrThrow<VoiceDraftResponse>(res);
}

export async function postVoiceConfirm(draftId: string, recording: Recording): Promise<VoiceConfirmResponse> {
  const durationMs = String(Math.min(recording.durationMs, MAX_RECORDING_MS));
  const body = audioFormData(recording, { draftId, durationMs });
  const res = await fetch("/api/voice/confirm", {
    method: "POST",
    credentials: "same-origin",
    body,
    cache: "no-store",
  });
  return parseJsonOrThrow<VoiceConfirmResponse>(res);
}

export async function saveFamilyPlace(input: {
  name: string;
  lat: number;
  lng: number;
  radiusM?: number;
}): Promise<PlaceItem> {
  const res = await fetch("/api/places", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ radiusM: 1000, ...input }),
    cache: "no-store",
  });
  const data = await parseJsonOrThrow<{ place: PlaceItem }>(res);
  return data.place;
}
