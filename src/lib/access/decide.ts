import type { SwitchState } from "@/lib/switches/reader";

/**
 * The private-testing gate (docs/05 "Private testing", docs/07 failure rules).
 * Pure function: every input comes from the server, never from the browser.
 */

export type Subject =
  | { kind: "anonymous" }
  | { kind: "lookup_failed" }
  | {
      kind: "user";
      id: string;
      /** null when the auth user has no AURÈLE account row */
      role: "parent" | "learner" | "platform_admin" | null;
      tester: "approved" | "revoked" | "none";
      /** learners only: from learner_profiles, null when no profile exists yet */
      audience?: "child_10_12" | "teen_13_17" | "adult" | null;
      status?: "active" | "paused" | "deleted" | null;
    };

export type DenyReason = "unavailable" | "not_signed_in" | "not_invited" | "paused";

export type AccessDecision =
  | { allow: true; userId: string; isAdmin: boolean; role: "parent" | "learner" | "platform_admin" }
  | { allow: false; reason: DenyReason };

export interface AccessInput {
  privateTesting: SwitchState;
  subject: Subject;
  /** true only for the admin status view, which stays reachable for diagnosis */
  adminStatusView?: boolean;
}

export function decideAccess({ privateTesting, subject, adminStatusView = false }: AccessInput): AccessDecision {
  if (subject.kind === "lookup_failed") return { allow: false, reason: "unavailable" };
  if (subject.kind === "anonymous") {
    // Settings failures are reported first so nobody learns more than "unavailable".
    return { allow: false, reason: privateTesting === "unavailable" ? "unavailable" : "not_signed_in" };
  }

  const isAdmin = subject.role === "platform_admin";

  if (privateTesting === "unavailable") {
    // A failed lookup is a denial, never "private testing is off". Only the
    // admin status view stays open, so the problem can be diagnosed.
    if (isAdmin && adminStatusView) return { allow: true, userId: subject.id, isAdmin, role: subject.role! };
    return { allow: false, reason: "unavailable" };
  }

  if (subject.role === null) return { allow: false, reason: "not_invited" };
  if (isAdmin) return { allow: true, userId: subject.id, isAdmin, role: subject.role! };

  if (privateTesting === "on") {
    if (subject.tester !== "approved") return { allow: false, reason: "not_invited" };
    // Only adults take part in private testing. A minor's account never gets
    // in, even if it were wrongly added as a tester or an audience switch is on.
    if (subject.role === "learner" && subject.audience && subject.audience !== "adult") {
      return { allow: false, reason: "not_invited" };
    }
    if (subject.status === "paused" || subject.status === "deleted") return { allow: false, reason: "paused" };
    return { allow: true, userId: subject.id, isAdmin, role: subject.role! };
  }

  // privateTesting === "off": only after a deliberate admin action recorded
  // against the access-stage conditions (docs/11). Audience, age and consent
  // checks for that case are added in later steps; until then deny.
  return { allow: false, reason: "not_invited" };
}
