import { describe, expect, it } from "vitest";
import { decideAccess, type Subject } from "@/lib/access/decide";
import type { SwitchState } from "@/lib/switches/reader";

const tester: Subject = { kind: "user", id: "t", role: "learner", tester: "approved" };
const revoked: Subject = { kind: "user", id: "r", role: "learner", tester: "revoked" };
const nonTester: Subject = { kind: "user", id: "n", role: "learner", tester: "none" };
const parentNonTester: Subject = { kind: "user", id: "p", role: "parent", tester: "none" };
const noAccount: Subject = { kind: "user", id: "x", role: null, tester: "none" };
const admin: Subject = { kind: "user", id: "a", role: "platform_admin", tester: "approved" };
const anonymous: Subject = { kind: "anonymous" };
const failed: Subject = { kind: "lookup_failed" };

const d = (privateTesting: SwitchState, subject: Subject, adminStatusView = false) =>
  decideAccess({ privateTesting, subject, adminStatusView });

describe("private-testing gate", () => {
  it("lets approved testers and the admin in while private testing is on", () => {
    expect(d("on", tester)).toEqual({ allow: true, userId: "t", isAdmin: false, role: "learner" });
    expect(d("on", admin)).toEqual({ allow: true, userId: "a", isAdmin: true, role: "platform_admin" });
  });

  it("refuses non-testers, revoked testers, parents and users without an account", () => {
    for (const s of [nonTester, revoked, parentNonTester, noAccount]) {
      expect(d("on", s)).toEqual({ allow: false, reason: "not_invited" });
    }
  });

  it("keeps minors out even if they were wrongly made testers", () => {
    for (const audience of ["teen_13_17", "child_10_12"] as const) {
      expect(d("on", { ...tester, audience })).toEqual({ allow: false, reason: "not_invited" });
    }
    expect(d("on", { ...tester, audience: "adult" }).allow).toBe(true);
  });

  it("lets parent testers in", () => {
    expect(d("on", { kind: "user", id: "p", role: "parent", tester: "approved" })).toEqual({ allow: true, userId: "p", isAdmin: false, role: "parent" });
  });

  it("shows paused accounts the paused notice", () => {
    expect(d("on", { ...tester, audience: "adult", status: "paused" })).toEqual({ allow: false, reason: "paused" });
  });

  it("asks anonymous visitors to sign in", () => {
    expect(d("on", anonymous)).toEqual({ allow: false, reason: "not_signed_in" });
  });

  describe("settings unavailable", () => {
    it("denies everyone, testers included, with a neutral reason", () => {
      for (const s of [tester, nonTester, revoked, noAccount, anonymous, admin]) {
        expect(d("unavailable", s)).toEqual({ allow: false, reason: "unavailable" });
      }
    });

    it("never treats a failed lookup as private testing off", () => {
      // With "off", an unapproved user would reach the later audience checks;
      // with a failed lookup they must stay blocked.
      expect(d("unavailable", nonTester).allow).toBe(false);
      expect(d("unavailable", revoked).allow).toBe(false);
    });

    it("keeps only the admin status view open, for the admin only", () => {
      expect(d("unavailable", admin, true)).toEqual({ allow: true, userId: "a", isAdmin: true, role: "platform_admin" });
      expect(d("unavailable", tester, true)).toEqual({ allow: false, reason: "unavailable" });
    });

    it("denies when the user lookup itself fails", () => {
      expect(d("on", failed)).toEqual({ allow: false, reason: "unavailable" });
    });
  });

  it("does not open access to non-testers if private testing is off (audience checks come later)", () => {
    expect(d("off", nonTester).allow).toBe(false);
    expect(d("off", admin).allow).toBe(true);
  });
});
