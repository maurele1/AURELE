import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashToken, TOKEN_PATTERN } from "./tokens";

export interface OpenInvitation {
  id: string;
  email: string;
  hash: string;
}

/** Returns the invitation only if it exists, is unused and unexpired. */
export async function findOpenInvitation(admin: SupabaseClient, token: string): Promise<OpenInvitation | null | "lookup_failed"> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const hash = hashToken(token);
  const { data, error } = await admin
    .from("tester_invitations")
    .select("id, email, used_at, expires_at")
    .eq("token_hash", hash)
    .maybeSingle();
  if (error) return "lookup_failed";
  if (!data || data.used_at || new Date(data.expires_at).getTime() <= Date.now()) return null;
  return { id: data.id, email: data.email, hash };
}
