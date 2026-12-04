"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getPublicEnv } from "@/lib/env";

// Browser client: anon key only. Used for sign-in and for reading the user's
// own rows through RLS. It must never be used for writes (CLAUDE.md rule 5);
// the database revokes insert, update and delete from browser roles anyway.
export function createSupabaseBrowserClient() {
  const env = getPublicEnv();
  return createBrowserClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
