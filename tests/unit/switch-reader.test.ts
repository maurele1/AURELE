import { describe, expect, it, vi } from "vitest";
import { cacheTtlFromEnv, createSwitchReader, type SwitchRow } from "@/lib/switches/reader";

const rows: SwitchRow[] = [
  { key: "access.private_testing", enabled: true, scope: {} },
  { key: "audience.teen_13_17", enabled: false, scope: {} },
  { key: "upload.pdf", enabled: true, scope: { countries: ["US"] } },
];

function clock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("switch reader", () => {
  it("returns on, off, and off for unknown keys", async () => {
    const r = createSwitchReader({ load: async () => rows });
    expect(await r.state("access.private_testing")).toBe("on");
    expect(await r.state("audience.teen_13_17")).toBe("off");
    expect(await r.state("does.not_exist")).toBe("off");
  });

  it("returns unavailable when the lookup fails, never on or off", async () => {
    const onFailure = vi.fn();
    const r = createSwitchReader({ load: async () => Promise.reject(Object.assign(new Error("db down"), { code: "08006" })), onFailure });
    expect(await r.state("access.private_testing")).toBe("unavailable");
    expect(await r.state("audience.teen_13_17")).toBe("unavailable");
    expect(onFailure).toHaveBeenCalledWith("switches.load_failed.08006");
  });

  it("treats malformed data as a failure", async () => {
    const r = createSwitchReader({ load: async () => null as unknown as SwitchRow[] });
    expect(await r.state("access.private_testing")).toBe("unavailable");
  });

  it("serves a successful read for up to 30 seconds, then fails closed", async () => {
    const c = clock();
    let fail = false;
    const load = vi.fn(async () => {
      if (fail) throw new Error("down");
      return rows;
    });
    const r = createSwitchReader({ load, now: c.now });
    expect(await r.state("access.private_testing")).toBe("on");
    fail = true;
    c.advance(29_999);
    expect(await r.state("access.private_testing")).toBe("on");
    expect(load).toHaveBeenCalledTimes(1);
    c.advance(1);
    expect(await r.state("access.private_testing")).toBe("unavailable");
    // A failure clears the snapshot: the old value is never served again.
    expect(await r.state("access.private_testing")).toBe("unavailable");
    fail = false;
    expect(await r.state("access.private_testing")).toBe("on");
  });

  it("never caches longer than 30 seconds, whatever it is asked", async () => {
    const c = clock();
    let fail = false;
    const r = createSwitchReader({ load: async () => (fail ? Promise.reject(new Error("x")) : rows), now: c.now, ttlMs: 10 * 60_000 });
    await r.state("access.private_testing");
    fail = true;
    c.advance(30_000);
    expect(await r.state("access.private_testing")).toBe("unavailable");
  });

  it("applies country scope", async () => {
    const r = createSwitchReader({ load: async () => rows });
    expect(await r.state("upload.pdf", { country: "US" })).toBe("on");
    expect(await r.state("upload.pdf", { country: "FR" })).toBe("off");
    expect(await r.state("upload.pdf")).toBe("off");
  });

  it("the test override can only shorten the cache", () => {
    expect(cacheTtlFromEnv(undefined)).toBe(30_000);
    expect(cacheTtlFromEnv("0")).toBe(0);
    expect(cacheTtlFromEnv("5000")).toBe(5000);
    expect(cacheTtlFromEnv("999999")).toBe(30_000);
    expect(cacheTtlFromEnv("-1")).toBe(30_000);
    expect(cacheTtlFromEnv("abc")).toBe(30_000);
  });
});
