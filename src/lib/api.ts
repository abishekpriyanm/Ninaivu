import type { LanguageCode } from "./languages";

export type MemberSummary = {
  id: string;
  name: string;
  language: string;
  isDemo: boolean;
};

export type ActiveMember = {
  id: string;
  familyId: string;
  name: string;
  email: string | null;
  language: LanguageCode;
  isDemo: boolean;
};

export type FamilySummary = {
  id: string;
  name: string;
  homeTown: string;
  homeLat: number;
  homeLng: number;
  members: MemberSummary[];
};

export type PlaceItem = {
  id: string;
  familyId: string;
  name: string;
  lat: number;
  lng: number;
  radiusM: number;
};

export type ReminderStatusValue = "OPEN" | "ACCEPTED" | "DONE" | "DECLINED" | "SNOOZED";

export type ReminderItem = {
  id: string;
  familyId: string;
  task: string;
  taskOriginal: string;
  transcript: string | null;
  status: ReminderStatusValue;
  language: string;
  place: { id: string; name: string; lat: number; lng: number; radiusM: number };
  createdBy: { id: string; name: string };
  assignee: { id: string; name: string } | null;
  acceptedBy: { id: string; name: string } | null;
  snoozedUntil: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ArrivalAlertItem = {
  reminderId: string;
  placeId: string;
  placeName: string;
  task: string;
};

export type CreateReminderPayload = {
  task: string;
  placeId: string;
  assigneeId: string | null;
};

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers,
    cache: "no-store",
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof data.code === "string" ? data.code : "REQUEST_FAILED";
    const message = typeof data.message === "string" ? data.message : "Something went wrong";
    throw new ApiClientError(res.status, code, message, data);
  }
  return data as T;
}

export async function switchDemoMember(memberId: string): Promise<ActiveMember> {
  const data = await apiFetch<{ member: ActiveMember }>("/api/auth/demo", {
    method: "POST",
    body: JSON.stringify({ memberId }),
  });
  return data.member;
}

export async function fetchReminders(signal?: AbortSignal): Promise<ReminderItem[]> {
  const data = await apiFetch<{ reminders: ReminderItem[] }>("/api/reminders", { signal });
  return data.reminders;
}

export async function createReminder(payload: CreateReminderPayload): Promise<ReminderItem> {
  const data = await apiFetch<{ reminder: ReminderItem }>("/api/reminders", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.reminder;
}

export async function acceptReminder(id: string): Promise<ReminderItem> {
  const data = await apiFetch<{ reminder: ReminderItem }>(`/api/reminders/${encodeURIComponent(id)}/accept`, {
    method: "POST",
  });
  return data.reminder;
}

export async function completeReminder(id: string): Promise<ReminderItem> {
  const data = await apiFetch<{ reminder: ReminderItem }>(`/api/reminders/${encodeURIComponent(id)}/done`, {
    method: "POST",
  });
  return data.reminder;
}

export async function declineReminder(id: string): Promise<ReminderItem> {
  const data = await apiFetch<{ reminder: ReminderItem }>(`/api/reminders/${encodeURIComponent(id)}/decline`, {
    method: "POST",
  });
  return data.reminder;
}

export async function snoozeReminder(id: string): Promise<ReminderItem> {
  const data = await apiFetch<{ reminder: ReminderItem }>(`/api/reminders/${encodeURIComponent(id)}/snooze`, {
    method: "POST",
  });
  return data.reminder;
}

export async function simulateArrival(placeId: string): Promise<ArrivalAlertItem[]> {
  const data = await apiFetch<{ alerts: ArrivalAlertItem[] }>("/api/arrivals/simulate", {
    method: "POST",
    body: JSON.stringify({ placeId }),
  });
  return data.alerts;
}
