import { ApiClientError, type ActiveMember, type FamilySummary } from "@/lib/api";
import type { LanguageCode } from "@/lib/languages";

/** Browser calls for accounts, families and invites. Errors arrive as ApiClientError with the server's message. */

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set("Content-Type", "application/json");
  const res = await fetch(url, { ...init, headers, credentials: "same-origin", cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      typeof data.code === "string" ? data.code : "REQUEST_FAILED",
      typeof data.message === "string" ? data.message : "Something went wrong",
      data,
    );
  }
  return data as T;
}

const post = <T>(url: string, body?: unknown) =>
  call<T>(url, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

export type SignUpPayload = { name: string; email: string; password: string; language: LanguageCode };
export type NewFamilyPayload = { name: string; homeTown: string; homeLat: number; homeLng: number };
export type PlaceHit = { name: string; displayName: string; lat: number; lng: number; osmId: string };

export const signUp = (p: SignUpPayload) => post<{ member: ActiveMember }>("/api/auth/signup", p);
export const logIn = (email: string, password: string) =>
  post<{ member: ActiveMember }>("/api/auth/login", { email, password });
export const logOut = () => post<{ ok: true }>("/api/auth/logout");
export const demoLogIn = (memberId: string) => post<{ member: ActiveMember }>("/api/auth/demo", { memberId });

export const fetchFamily = (signal?: AbortSignal) =>
  call<{ member: ActiveMember; family: FamilySummary }>("/api/family", { signal });
export const createFamily = (p: NewFamilyPayload) => post<{ family: FamilySummary }>("/api/family", p);
export const fetchInvite = () => post<{ url: string }>("/api/family/invite");
export const joinFamily = (token: string) => post<{ family: FamilySummary }>("/api/family/join", { token });

export const searchPlaces = (q: string, signal?: AbortSignal) =>
  call<{ results: PlaceHit[] }>(`/api/places/search?q=${encodeURIComponent(q)}`, { signal });

/** First issue message from a 400 INVALID_INPUT, else the error message. */
export function errorMessage(err: unknown, fallback = "Something went wrong. Try again."): string {
  if (!(err instanceof ApiClientError)) return fallback;
  const issues = err.details?.issues;
  if (err.code === "INVALID_INPUT" && Array.isArray(issues) && issues.length > 0) {
    const first = issues[0] as { path?: unknown[]; message?: string };
    const field = Array.isArray(first.path) && first.path.length ? `${String(first.path[0])}: ` : "";
    return `${field}${first.message ?? "Invalid input"}`;
  }
  return err.message;
}

/** Only same-site paths are allowed as a post-login destination. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}
