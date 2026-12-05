import { ADULT_TERMS, PARENT_PERMISSION, TEEN_AGREEMENT } from "@/lib/texts/fixed-texts";

/**
 * May this learner start tutoring? (docs/02 step 1.5, docs/05 "Who can do what".)
 * Pure function: every input is loaded on the server with the service role.
 *
 * - Adults: a complete profile and the current adult terms (T3).
 * - Teens: a complete profile, then the current parent permission (T4) given
 *   by a parent who is still linked, then their own agreement (T1).
 * - Children: never, until verified parental consent exists (Milestone 2).
 * A consent only counts for the text version currently shown; a new version
 * needs a new consent.
 */

export type Readiness =
  | "ready"
  | "needs_profile"
  | "needs_parent_permission"
  | "needs_agreement"
  | "not_allowed";

export interface ReadinessProfile {
  audience: "child_10_12" | "teen_13_17" | "adult";
  status: "active" | "paused" | "deleted";
  curriculum: string | null;
  level: string | null;
  subjects: readonly string[];
  language: string | null;
}

export interface ReadinessConsent {
  kind: string;
  text_version: string;
  given_by: string;
  withdrawn_at: string | null;
}

export interface ReadinessInput {
  learnerId: string;
  role: "learner" | "parent" | "platform_admin" | null;
  profile: ReadinessProfile | null;
  consents: readonly ReadinessConsent[];
  linkedParentIds: readonly string[];
}

export const CURRENT_VERSIONS = {
  adult_terms: ADULT_TERMS.versionId,
  responsibility_agreement: TEEN_AGREEMENT.versionId,
  parent_permission: PARENT_PERMISSION.versionId,
} as const;

export function profileComplete(p: ReadinessProfile): boolean {
  return Boolean(p.curriculum?.trim() && p.level?.trim() && p.language && p.subjects.length > 0);
}

function hasActive(consents: readonly ReadinessConsent[], kind: keyof typeof CURRENT_VERSIONS, by?: (id: string) => boolean) {
  return consents.some(
    (c) => c.kind === kind && c.withdrawn_at === null && c.text_version === CURRENT_VERSIONS[kind] && (!by || by(c.given_by)),
  );
}

export function decideReadiness({ learnerId, role, profile, consents, linkedParentIds }: ReadinessInput): Readiness {
  if (role !== "learner") return "not_allowed";
  if (!profile) return "needs_profile";
  if (profile.status !== "active") return "not_allowed";
  if (profile.audience === "child_10_12") return "not_allowed";
  if (!profileComplete(profile)) return "needs_profile";

  if (profile.audience === "adult") {
    return hasActive(consents, "adult_terms", (id) => id === learnerId) ? "ready" : "needs_agreement";
  }

  // Teen: permission from a parent who is still linked, then the teen's own agreement.
  const linked = new Set(linkedParentIds);
  if (!hasActive(consents, "parent_permission", (id) => linked.has(id))) return "needs_parent_permission";
  return hasActive(consents, "responsibility_agreement", (id) => id === learnerId) ? "ready" : "needs_agreement";
}
