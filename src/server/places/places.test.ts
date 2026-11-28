import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import {
  _resetPlacesStateForTesting,
  resolve,
  save,
  search,
  type PlaceView,
} from "./index";

const CHENNAI_HOME = { id: "demo-family", homeLat: 13.0827, homeLng: 80.2707 };
const BENGALURU_HOME = { id: "blr-family", homeLat: 12.9716, homeLng: 77.5946 };

const state = vi.hoisted(() => ({
  families: {} as Record<string, { id: string; homeLat: number; homeLng: number }>,
  savedPlaces: [] as PlaceView[],
}));

const { prismaMock } = vi.hoisted(() => {
  const mock = {
    family: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return state.families[where.id] ?? null;
      }),
    },
    place: {
      findMany: vi.fn(async ({ where }: { where: { familyId: string } }) => {
        return state.savedPlaces
          .filter((p) => p.familyId === where.familyId)
          .sort((a, b) => a.name.localeCompare(b.name));
      }),
      findFirst: vi.fn(async ({ where }: { where: { familyId: string; name: { equals: string } } }) => {
        const target = where.name.equals.toLowerCase();
        return state.savedPlaces.find((p) => p.familyId === where.familyId && p.name.toLowerCase() === target) ?? null;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { name: string; lat: number; lng: number; radiusM: number };
        }) => {
          const idx = state.savedPlaces.findIndex((p) => p.id === where.id);
          state.savedPlaces[idx] = { ...state.savedPlaces[idx], ...data };
          return state.savedPlaces[idx];
        },
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: { familyId: string; name: string; lat: number; lng: number; radiusM: number };
        }) => {
          const created: PlaceView = { id: `place-${state.savedPlaces.length + 1}`, ...data };
          state.savedPlaces.push(created);
          return created;
        },
      ),
    },
    $transaction: vi.fn(),
  };
  mock.$transaction.mockImplementation(async <T>(fn: (tx: typeof mock) => Promise<T>) => fn(mock));
  return { prismaMock: mock };
});

vi.mock("../db", () => ({ prisma: prismaMock }));

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("places module", () => {
  const originalUserAgent = process.env.NOMINATIM_USER_AGENT;

  beforeEach(() => {
    _resetPlacesStateForTesting();
    state.families = {
      [CHENNAI_HOME.id]: { ...CHENNAI_HOME },
      [BENGALURU_HOME.id]: { ...BENGALURU_HOME },
    };
    state.savedPlaces = [
      {
        id: "demo-place-pudupet",
        familyId: CHENNAI_HOME.id,
        name: "Pudupet",
        lat: 13.0713,
        lng: 80.2667,
        radiusM: 1000,
      },
    ];
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (originalUserAgent === undefined) {
      delete process.env.NOMINATIM_USER_AGENT;
    } else {
      process.env.NOMINATIM_USER_AGENT = originalUserAgent;
    }
  });

  it("spaces upstream Nominatim requests at least 1 s apart", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T00:00:00.000Z"));

    const fetchMock = vi.fn(async () =>
      makeJsonResponse([
        {
          osm_type: "node",
          osm_id: 1,
          name: "Test",
          display_name: "Test, Chennai, India",
          lat: "13.07",
          lon: "80.26",
        },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const p1 = search(CHENNAI_HOME.id, "Pudupet");
    const p2 = search(CHENNAI_HOME.id, "Mylapore");

    // Flush microtasks so request 1 runs and request 2 queues its 1 s delay.
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // At 999 ms, request 2 must still be waiting.
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // At 1000 ms, request 2 fires.
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await expect(Promise.all([p1, p2])).resolves.toHaveLength(2);
  });

  it("returns cached results for identical normalized query + home without a second fetch", async () => {
    const fetchMock = vi.fn(async () =>
      makeJsonResponse([
        {
          osm_type: "node",
          osm_id: 101,
          name: "Mylapore",
          display_name: "Mylapore, Chennai, Tamil Nadu, India",
          lat: "13.0368",
          lon: "80.2676",
        },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const first = await search(CHENNAI_HOME.id, "Mylapore");
    const second = await search(CHENNAI_HOME.id, "  mylapore   ");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);

    // Different home coordinates should miss the cache and query with the new viewbox.
    await search(BENGALURU_HOME.id, "Mylapore");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sets the User-Agent header from NOMINATIM_USER_AGENT and includes viewbox + countrycodes", async () => {
    process.env.NOMINATIM_USER_AGENT = "Ninaivu-test-agent/1.0";
    const fetchMock = vi.fn(async () => makeJsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    await search(CHENNAI_HOME.id, "Adyar");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [rawUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const url = new URL(rawUrl);
    expect(url.origin + url.pathname).toBe("https://nominatim.openstreetmap.org/search");
    expect(url.searchParams.get("format")).toBe("jsonv2");
    expect(url.searchParams.get("countrycodes")).toBe("in");
    expect(url.searchParams.get("bounded")).toBe("0");
    expect(url.searchParams.get("limit")).toBe("5");
    expect(url.searchParams.get("q")).toBe("adyar");
    expect(url.searchParams.get("viewbox")).toMatch(/^-?\d+\.\d+,-?\d+\.\d+,-?\d+\.\d+,-?\d+\.\d+$/);

    const headers = new Headers(init.headers);
    expect(headers.get("User-Agent")).toBe("Ninaivu-test-agent/1.0");
  });

  it("sorts Chennai's Pudupet first given a home in Chennai", async () => {
    const fetchMock = vi.fn(async () =>
      makeJsonResponse([
        {
          osm_type: "node",
          osm_id: 2001,
          name: "Pudupet",
          display_name: "Pudupet, Cuddalore, Tamil Nadu, India",
          lat: "11.7480",
          lon: "79.7714",
        },
        {
          osm_type: "node",
          osm_id: 2002,
          name: "Pudupet",
          display_name: "Pudupet, Tirunelveli, Tamil Nadu, India",
          lat: "8.7289",
          lon: "77.7081",
        },
        {
          osm_type: "node",
          osm_id: 2003,
          name: "Pudupet",
          display_name: "Pudupet, Chennai, Tamil Nadu, India",
          lat: "13.0713",
          lon: "80.2667",
        },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await search(CHENNAI_HOME.id, "Pudupet");

    expect(results).toHaveLength(3);
    expect(results[0]).toEqual({
      name: "Pudupet",
      displayName: "Pudupet, Chennai, Tamil Nadu, India",
      lat: 13.0713,
      lng: 80.2667,
      osmId: "node/2003",
    });
  });

  it("resolve() prefers a saved Family place (case, space, and transliteration tolerant)", async () => {
    const fetchMock = vi.fn(async () =>
      makeJsonResponse([
        {
          osm_type: "node",
          osm_id: 3001,
          name: "Anna Nagar",
          display_name: "Anna Nagar, Chennai, Tamil Nadu, India",
          lat: "13.0850",
          lon: "80.2101",
        },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const exact = await resolve(CHENNAI_HOME.id, "  pudu pet  ");
    expect(exact).toEqual({
      kind: "family",
      place: state.savedPlaces[0],
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const transliterated = await resolve(CHENNAI_HOME.id, "pudupettai");
    expect(transliterated).toEqual({
      kind: "family",
      place: state.savedPlaces[0],
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const fallback = await resolve(CHENNAI_HOME.id, "Anna Nagar");
    expect(fallback.kind).toBe("candidates");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("save() rejects radii outside 250–2000 m and upserts by family + name", async () => {
    await expect(
      save(CHENNAI_HOME.id, { name: "Too Small", lat: 13.08, lng: 80.27, radiusM: 200 }),
    ).rejects.toThrow(ZodError);

    await expect(
      save(CHENNAI_HOME.id, { name: "Too Large", lat: 13.08, lng: 80.27, radiusM: 2500 }),
    ).rejects.toThrow(ZodError);

    // Upserting existing "Pudupet" (case-insensitive) updates its radius instead of duplicating.
    const updated = await save(CHENNAI_HOME.id, {
      name: "pudupet",
      lat: 13.0713,
      lng: 80.2667,
      radiusM: 1500,
    });
    expect(updated.id).toBe("demo-place-pudupet");
    expect(updated.radiusM).toBe(1500);

    // Omitting radiusM uses the 1000 m default.
    const created = await save(CHENNAI_HOME.id, {
      name: "Mylapore",
      lat: 13.0368,
      lng: 80.2676,
    });
    expect(created.radiusM).toBe(1000);
    expect(state.savedPlaces).toHaveLength(2);
  });

  it("handles empty queries, none resolution, and 8 s request timeouts", async () => {
    const fetchMock = vi.fn(async () => makeJsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    expect(await search(CHENNAI_HOME.id, "   ")).toEqual([]);
    expect(await resolve(CHENNAI_HOME.id, "   ")).toEqual({ kind: "none" });
    expect(await resolve(CHENNAI_HOME.id, "Unknown Place XYZ")).toEqual({ kind: "none" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T00:05:00.000Z"));
    _resetPlacesStateForTesting();

    const hangingFetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        }),
    );
    vi.stubGlobal("fetch", hangingFetch);

    const pending = search(CHENNAI_HOME.id, "T Nagar");
    const assertion = expect(pending).rejects.toMatchObject({
      status: 504,
      code: "PLACES_SEARCH_TIMEOUT",
    });
    await vi.advanceTimersByTimeAsync(8000);
    await assertion;
  });
});
