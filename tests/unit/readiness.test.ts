import { describe, expect, it } from "vitest";
import { CURRENT_VERSIONS, decideReadiness, type ReadinessInput, type ReadinessProfile } from "@/lib/consent/readiness";

const LEARNER = "learner-1";
const PARENT = "parent-1";
const OTHER = "parent-2";

const profile = (over: Partial<ReadinessProfile> = {}): ReadinessProfile => ({
  audience: "teen_13_17",
  status: "active",
  curriculum: "US high school",
  level: "grade 10",
  subjects: ["math"],
  language: "en",
  ...over,
});
const consent = (kind: keyof typeof CURRENT_VERSIONS, given_by: string, over: { text_version?: string; withdrawn_at?: string | null } = {}) => ({
  kind,
  given_by,
  text_version: over.text_version ?? CURRENT_VERSIONS[kind],
  withdrawn_at: over.withdrawn_at ?? null,
});
const input = (over: Partial<ReadinessInput> = {}): ReadinessInput => ({
  learnerId: LEARNER,
  role: "learner",
  profile: profile(),
  consents: [],
  linkedParentIds: [PARENT],
  ...over,
});

describe("a synthetic teen cannot start tutoring before parent permission and agreement", () => {
  it("no profile → needs_profile", () => {
    expect(decideReadiness(input({ profile: null }))).toBe("needs_profile");
  });
  it("an incomplete profile (no curriculum, level, subject or language) → needs_profile", () => {
    for (const p of [{ curriculum: null }, { level: " " }, { subjects: [] }, { language: null }]) {
      expect(decideReadiness(input({ profile: profile(p) }))).toBe("needs_profile");
    }
  });
  it("complete profile, nothing else → needs_parent_permission", () => {
    expect(decideReadiness(input())).toBe("needs_parent_permission");
  });
  it("the teen's own agreement alone is not enough", () => {
    expect(decideReadiness(input({ consents: [consent("responsibility_agreement", LEARNER)] }))).toBe("needs_parent_permission");
  });
  it("parent permission alone → needs_agreement", () => {
    expect(decideReadiness(input({ consents: [consent("parent_permission", PARENT)] }))).toBe("needs_agreement");
  });
  it("permission from the linked parent and the teen's agreement → ready", () => {
    expect(decideReadiness(input({ consents: [consent("parent_permission", PARENT), consent("responsibility_agreement", LEARNER)] }))).toBe("ready");
  });
  it("permission recorded by someone who is not a linked parent does not count", () => {
    for (const by of [OTHER, LEARNER]) {
      expect(decideReadiness(input({ consents: [consent("parent_permission", by), consent("responsibility_agreement", LEARNER)] }))).toBe("needs_parent_permission");
    }
  });
  it("permission stops counting once that parent is no longer linked", () => {
    const consents = [consent("parent_permission", PARENT), consent("responsibility_agreement", LEARNER)];
    expect(decideReadiness(input({ consents, linkedParentIds: [] }))).toBe("needs_parent_permission");
  });
  it("withdrawn permission does not count", () => {
    const consents = [consent("parent_permission", PARENT, { withdrawn_at: "2026-12-05T00:00:00Z" }), consent("responsibility_agreement", LEARNER)];
    expect(decideReadiness(input({ consents }))).toBe("needs_parent_permission");
  });
  it("an older text version does not count, for permission or agreement", () => {
    expect(decideReadiness(input({ consents: [consent("parent_permission", PARENT, { text_version: "consent.parent_permission.v0.0" }), consent("responsibility_agreement", LEARNER)] }))).toBe("needs_parent_permission");
    expect(decideReadiness(input({ consents: [consent("parent_permission", PARENT), consent("responsibility_agreement", LEARNER, { text_version: "agreement.teen.v0.0" })] }))).toBe("needs_agreement");
  });
  it("the adult terms do not replace a teen's agreement", () => {
    expect(decideReadiness(input({ consents: [consent("parent_permission", PARENT), consent("adult_terms", LEARNER)] }))).toBe("needs_agreement");
  });
  it("an agreement recorded by someone else (e.g. the parent) does not count", () => {
    expect(decideReadiness(input({ consents: [consent("parent_permission", PARENT), consent("responsibility_agreement", PARENT)] }))).toBe("needs_agreement");
  });
});

describe("adults, children, paused accounts and other roles", () => {
  const adult = profile({ audience: "adult" });
  it("an adult needs their own current adult terms", () => {
    expect(decideReadiness(input({ profile: adult, linkedParentIds: [] }))).toBe("needs_agreement");
    expect(decideReadiness(input({ profile: adult, consents: [consent("responsibility_agreement", LEARNER)] }))).toBe("needs_agreement");
    expect(decideReadiness(input({ profile: adult, consents: [consent("adult_terms", LEARNER)] }))).toBe("ready");
    expect(decideReadiness(input({ profile: adult, consents: [consent("adult_terms", LEARNER, { text_version: "agreement.adult.v0.0" })] }))).toBe("needs_agreement");
  });
  it("a child is never ready (verified parental consent comes in Milestone 2)", () => {
    const consents = [consent("parent_permission", PARENT), consent("responsibility_agreement", LEARNER)];
    expect(decideReadiness(input({ profile: profile({ audience: "child_10_12" }), consents }))).toBe("not_allowed");
  });
  it("paused or deleted accounts are never ready", () => {
    const consents = [consent("parent_permission", PARENT), consent("responsibility_agreement", LEARNER)];
    for (const status of ["paused", "deleted"] as const) {
      expect(decideReadiness(input({ profile: profile({ status }), consents }))).toBe("not_allowed");
    }
  });
  it("parents, admins and accounts without a role never tutor", () => {
    for (const role of ["parent", "platform_admin", null] as const) {
      expect(decideReadiness(input({ role, profile: profile({ audience: "adult" }), consents: [consent("adult_terms", LEARNER)] }))).toBe("not_allowed");
    }
  });
});
