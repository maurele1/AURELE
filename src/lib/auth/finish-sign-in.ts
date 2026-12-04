import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decideAccess, type AccessDecision } from "@/lib/access/decide";
import { loadSubject } from "@/lib/access/subject";
import type { SwitchState } from "@/lib/switches/reader";
import { logEvent } from "@/lib/log";

/**
 * After credentials are verified: apply the private-testing gate. A user who
 * may not enter is signed straight back out, so no session is left behind.
 */
export async function finishSignIn(
  session: SupabaseClient,
  admin: SupabaseClient,
  userId: string,
  privateTesting: SwitchState,
): Promise<AccessDecision> {
  const subject = await loadSubject(admin, userId);
  const decision = decideAccess({ privateTesting, subject });
  if (!decision.allow) {
    await session.auth.signOut();
    logEvent("info", "sign_in.denied", { reason: decision.reason });
  }
  return decision;
}

export function landingFor(decision: Extract<AccessDecision, { allow: true }>): string {
  if (decision.isAdmin) return "/admin/testers";
  if (decision.role === "parent") return "/parent";
  return "/home";
}
