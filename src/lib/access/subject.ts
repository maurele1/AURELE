import type { SupabaseClient } from "@supabase/supabase-js";
import type { Subject } from "./decide";

/** Loads the role and tester status for a verified auth user id, with the service-role client. */
export async function loadSubject(admin: SupabaseClient, userId: string | null): Promise<Subject> {
  if (!userId) return { kind: "anonymous" };
  try {
    const [acc, tester] = await Promise.all([
      admin.from("accounts").select("role").eq("id", userId).maybeSingle(),
      admin.from("approved_testers").select("revoked_at").eq("account_id", userId).maybeSingle(),
    ]);
    if (acc.error || tester.error) return { kind: "lookup_failed" };
    return {
      kind: "user",
      id: userId,
      role: (acc.data?.role as "parent" | "learner" | "platform_admin" | undefined) ?? null,
      tester: !tester.data ? "none" : tester.data.revoked_at ? "revoked" : "approved",
    };
  } catch {
    return { kind: "lookup_failed" };
  }
}
