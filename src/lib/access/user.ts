import type { SupabaseClient, User } from "@supabase/supabase-js";

export type VerifiedUser = { kind: "user"; user: User } | { kind: "anonymous" } | { kind: "lookup_failed" };

/** Verifies the session with Supabase Auth (not just the cookie). */
export async function verifyUser(client: SupabaseClient): Promise<VerifiedUser> {
  try {
    const { data, error } = await client.auth.getUser();
    if (data?.user) return { kind: "user", user: data.user };
    if (!error) return { kind: "anonymous" };
    const status = (error as { status?: number }).status;
    if (error.name === "AuthSessionMissingError" || (status !== undefined && status >= 400 && status < 500)) {
      return { kind: "anonymous" };
    }
    return { kind: "lookup_failed" };
  } catch {
    return { kind: "lookup_failed" };
  }
}
