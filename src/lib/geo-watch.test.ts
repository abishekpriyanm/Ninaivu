import { describe, expect, it, vi } from "vitest";
import { EARTH_RADIUS_M } from "@/server/geo";
import { SEND_DISTANCE_M, SEND_INTERVAL_MS, shouldSend, watchArrivals } from "./geo-watch";

// Pudupet, Chennai — the seeded demo place (1 km radius).
const pudupet = { lat: 13.0713, lng: 80.2667 };

/** A point `meters` due north of `p`. */
function north(p: { lat: number; lng: number }, meters: number) {
  return { lat: p.lat + (meters / EARTH_RADIUS_M) * (180 / Math.PI), lng: p.lng };
}

const T0 = 1_000_000;
const sec = (s: number) => T0 + s * 1000;

describe("geo-watch.shouldSend (at most every 30 s or after 100 m)", () => {
  const last = { at: T0, pos: pudupet };

  it("sends the first position", () => {
    expect(shouldSend(null, T0, pudupet)).toBe(true);
  });

  it("does not send after 29 s and 50 m", () => {
    expect(shouldSend(last, sec(29), north(pudupet, 50))).toBe(false);
  });

  it("sends after 31 s even without moving", () => {
    expect(shouldSend(last, sec(31), pudupet)).toBe(true);
  });

  it("sends after 120 m of movement even within 30 s", () => {
    expect(shouldSend(last, sec(5), north(pudupet, 120))).toBe(true);
  });

  it("uses the documented thresholds", () => {
    expect(SEND_INTERVAL_MS).toBe(30_000);
    expect(SEND_DISTANCE_M).toBe(100);
  });
});

type Success = (p: GeolocationPosition) => void;
type Failure = (e: GeolocationPositionError) => void;

function fakeGeolocation() {
  let success: Success | null = null;
  let failure: Failure | null = null;
  let options: PositionOptions | undefined;
  const cleared: number[] = [];
  const geo = {
    watchPosition: vi.fn((s: Success, f: Failure, o?: PositionOptions) => {
      success = s;
      failure = f;
      options = o;
      return 7;
    }),
    clearWatch: vi.fn((id: number) => cleared.push(id)),
    getCurrentPosition: vi.fn(),
  } as unknown as Geolocation;
  return {
    geo,
    cleared,
    options: () => options,
    fix(pos: { lat: number; lng: number }) {
      success?.({ coords: { latitude: pos.lat, longitude: pos.lng } } as GeolocationPosition);
    },
    fail(code: 1 | 2 | 3) {
      failure?.({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError);
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("geo-watch.watchArrivals", () => {
  it("watches with high accuracy off, throttles sends and passes alerts on", async () => {
    const fake = fakeGeolocation();
    let t = T0;
    const alert = { reminderId: "r1", placeId: "p1", placeName: "Pudupet", task: "Buy a fan belt" };
    const send = vi.fn().mockResolvedValue([alert]);
    const onAlerts = vi.fn();
    const statuses: string[] = [];

    const stop = watchArrivals({ geolocation: fake.geo, send, onAlerts, now: () => t, onStatus: (s) => statuses.push(s) });
    expect(fake.options()?.enableHighAccuracy).toBe(false);
    expect(statuses).toEqual(["asking"]);

    fake.fix(pudupet);
    await flush();
    expect(statuses).toEqual(["asking", "watching"]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(onAlerts).toHaveBeenCalledWith([alert]);

    t = sec(29);
    fake.fix(north(pudupet, 50));
    await flush();
    expect(send).toHaveBeenCalledTimes(1);

    t = sec(31);
    fake.fix(north(pudupet, 50));
    await flush();
    expect(send).toHaveBeenCalledTimes(2);

    stop();
    expect(fake.cleared).toEqual([7]);
    fake.fix(north(pudupet, 500));
    await flush();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("reports denied and stops watching when permission is refused", () => {
    const fake = fakeGeolocation();
    const statuses: string[] = [];
    watchArrivals({ geolocation: fake.geo, send: vi.fn(), onAlerts: vi.fn(), onStatus: (s) => statuses.push(s) });
    fake.fail(1);
    expect(statuses).toEqual(["asking", "denied"]);
    expect(fake.cleared).toEqual([7]);
  });

  it("reports unavailable when the browser has no geolocation", () => {
    const statuses: string[] = [];
    watchArrivals({ geolocation: null, onAlerts: vi.fn(), onStatus: (s) => statuses.push(s) });
    expect(statuses).toEqual(["unavailable"]);
  });
});
