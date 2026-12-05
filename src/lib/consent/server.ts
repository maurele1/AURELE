import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decideReadiness, type Readiness, type ReadinessProfile } from "./readiness";

/** Loads everything decideReadiness needs. Returns "unavailable" when a lookup fails (deny). */
export async function loadReadiness(admin: SupabaseClient, learnerId: string): Promise<Readiness | "unavailable"> {
  try {
    const [acc, profile, consents, links] = await Promise.all([
      admin.from("accounts").select("role").eq("id", learnerId).maybeSingle(),
      admin.from("learner_profiles").select("audience, status, curriculum, level, subjects, language").eq("learner_id", learnerId).maybeSingle(),
      admin.from("consents").select("kind, text_version, given_by, withdrawn_at").eq("learner_id", learnerId).is("withdrawn_at", null),
      admin.from("parent_links").select("parent_id").eq("learner_id", learnerId),
    ]);
    if (acc.error || profile.error || consents.error || links.error) return "unavailable";
    return decideReadiness({
      learnerId,
      role: (acc.data?.role as "learner" | "parent" | "platform_admin" | undefined) ?? null,
      profile: (profile.data as ReadinessProfile | null) ?? null,
      consents: consents.data ?? [],
      linkedParentIds: (links.data ?? []).map((l) => l.parent_id as string),
    });
  } catch {
    return "unavailable";
  }
}

const NOT_READY_MESSAGES: Record<Exclude<Readiness, "ready">, string> = {
  needs_profile: "Please complete your profile first.",
  needs_parent_permission: "Your parent needs to give permission first.",
  needs_agreement: "Please read and accept the agreement first.",
  not_allowed: "This action is not available for this account.",
};

/**
 * For every tutoring route (step 1.9 onwards): returns a denial response, or
 * null when the learner may start tutoring. A lookup failure denies.
 */
export async function requireTutoringReady(admin: SupabaseClient, learnerId: string): Promise<Response | null> {
  const r = await loadReadiness(admin, learnerId);
  if (r === "ready") return null;
  if (r === "unavailable") {
    return Response.json({ error: "unavailable", message: "AURÈLE is unavailable right now. Please try again in a moment." }, { status: 503 });
  }
  return Response.json({ error: r, message: NOT_READY_MESSAGES[r] }, { status: 403 });
}
