import { randomUUID } from "node:crypto";
import type { ErrandDraft } from "../errands";
import type { PlaceResolution } from "../places";

export const DRAFT_TTL_MS = 10 * 60 * 1000;
export const MAX_CONFIRM_ATTEMPTS = 2;

export type DraftEntry = {
  draftId: string;
  familyId: string;
  memberId: string;
  transcript: string;
  draft: ErrandDraft;
  place: PlaceResolution;
  radiusM: number;
  radiusOverridden: boolean;
  selectedCandidateOsmId?: string;
  attempts: number;
  createdAt: number;
  expiresAt: number;
};

export type NewDraftEntry = Omit<DraftEntry, "draftId" | "attempts" | "createdAt" | "expiresAt">;
export type DraftPatch = Partial<Omit<DraftEntry, "draftId" | "familyId" | "memberId" | "createdAt" | "expiresAt">>;

const globalForDrafts = globalThis as unknown as {
  __ninaivuVoiceDrafts?: Map<string, DraftEntry>;
};

function store(): Map<string, DraftEntry> {
  if (!globalForDrafts.__ninaivuVoiceDrafts) {
    globalForDrafts.__ninaivuVoiceDrafts = new Map<string, DraftEntry>();
  }
  return globalForDrafts.__ninaivuVoiceDrafts;
}

export function pruneExpiredDrafts(now = Date.now()): void {
  const map = store();
  for (const [id, entry] of map) {
    if (now >= entry.expiresAt) {
      map.delete(id);
    }
  }
}

export function createDraft(input: NewDraftEntry, now = Date.now()): DraftEntry {
  pruneExpiredDrafts(now);
  const entry: DraftEntry = {
    ...input,
    draftId: randomUUID(),
    attempts: 0,
    createdAt: now,
    expiresAt: now + DRAFT_TTL_MS,
  };
  store().set(entry.draftId, entry);
  return entry;
}

export function getDraft(draftId: string, now = Date.now()): DraftEntry | null {
  const map = store();
  const entry = map.get(draftId);
  if (!entry) return null;
  if (now >= entry.expiresAt) {
    map.delete(draftId);
    return null;
  }
  return entry;
}

export function updateDraft(draftId: string, patch: DraftPatch, now = Date.now()): DraftEntry | null {
  const existing = getDraft(draftId, now);
  if (!existing) return null;
  const updated: DraftEntry = { ...existing, ...patch };
  store().set(draftId, updated);
  return updated;
}

export function deleteDraft(draftId: string): void {
  store().delete(draftId);
}

/** Clears all in-memory voice drafts (intended for Vitest isolation). */
export function _resetDraftsForTesting(): void {
  store().clear();
}
