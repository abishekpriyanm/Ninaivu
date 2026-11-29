import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AlreadyAcceptedError } from "./errors";
import { routeError } from "./http";
import { KeyNotSetError, SarvamError } from "./sarvam";

describe("routeError", () => {
  it("maps a missing Sarvam key to 503 SARVAM_KEY_NOT_SET", async () => {
    const res = routeError(new KeyNotSetError());
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("SARVAM_KEY_NOT_SET");
  });

  it("maps a failed Sarvam call to 502 SARVAM_UNAVAILABLE", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = routeError(new SarvamError("speech-to-text failed", 500));
    expect(res.status).toBe(502);
    expect((await res.json()).code).toBe("SARVAM_UNAVAILABLE");
    log.mockRestore();
  });

  it("maps bad input to 400 and a lost accept race to 409 with the accepter", async () => {
    const bad = z.object({ task: z.string() }).safeParse({});
    expect(routeError(bad.error).status).toBe(400);
    const res = routeError(new AlreadyAcceptedError({ id: "demo-appa", name: "Appa" }));
    expect(res.status).toBe(409);
    expect((await res.json()).acceptedBy.name).toBe("Appa");
  });
});
