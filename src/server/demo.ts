/**
 * Fixed ids for the seeded demo family (prisma/seed.ts). Stable across restarts,
 * so links, tests and the "Who am I?" switcher can refer to them.
 */
export const DEMO_FAMILY_ID = "demo-family";

export const DEMO_FAMILY = {
  id: DEMO_FAMILY_ID,
  name: "Demo family",
  homeTown: "Chennai",
  homeLat: 13.0827,
  homeLng: 80.2707,
} as const;

export const DEMO_MEMBERS = [
  { id: "demo-amma", name: "Amma", language: "ta-IN" },
  { id: "demo-appa", name: "Appa", language: "ta-IN" },
  { id: "demo-abishek", name: "Abishek", language: "en-IN" },
  { id: "demo-didi", name: "Didi", language: "hi-IN" },
] as const;

export type DemoMemberId = (typeof DEMO_MEMBERS)[number]["id"];

/** The member a visitor with no session sees the home screen as. */
export const DEFAULT_DEMO_MEMBER_ID: DemoMemberId = "demo-amma";

export const DEMO_PLACES = [
  { id: "demo-place-pudupet", name: "Pudupet", lat: 13.0713, lng: 80.2667, radiusM: 1000 },
] as const;
