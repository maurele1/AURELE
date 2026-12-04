import { describe, expect, it } from "vitest";
import { ageOn, audienceFor } from "@/lib/auth/age";

const today = new Date(Date.UTC(2026, 11, 4)); // 2026-12-04

describe("audience from birth date", () => {
  it("follows the docs/05 bands, on birthdays exactly", () => {
    expect(audienceFor("2016-12-05", today)).toBeNull(); // 9, turns 10 tomorrow
    expect(audienceFor("2016-12-04", today)).toBe("child_10_12");
    expect(audienceFor("2013-12-05", today)).toBe("child_10_12"); // 12
    expect(audienceFor("2013-12-04", today)).toBe("teen_13_17");
    expect(audienceFor("2008-12-05", today)).toBe("teen_13_17"); // 17
    expect(audienceFor("2008-12-04", today)).toBe("adult");
  });

  it("rejects impossible or future dates", () => {
    expect(audienceFor("2010-02-30", today)).toBeNull();
    expect(audienceFor("2030-01-01", today)).toBeNull();
    expect(audienceFor("12/04/2010", today)).toBeNull();
    expect(ageOn("2027-01-01", today)).toBeLessThan(0);
  });

  it("handles 29 February birthdays", () => {
    expect(ageOn("2012-02-29", new Date(Date.UTC(2025, 1, 28)))).toBe(12);
    expect(ageOn("2012-02-29", new Date(Date.UTC(2025, 2, 1)))).toBe(13);
  });
});
