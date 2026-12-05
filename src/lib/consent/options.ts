import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface Option { code: string; label: string }

/** Countries and languages that are switched on (docs/07). Empty on lookup failure. */
export async function openOptions(admin: SupabaseClient): Promise<{ countries: Option[]; languages: Option[] } | null> {
  const { data, error } = await admin.from("feature_switches").select("key").eq("enabled", true).or("key.like.country.%,key.like.language.%");
  if (error) return null;
  const regions = new Intl.DisplayNames(["en"], { type: "region" });
  const languages = new Intl.DisplayNames(["en"], { type: "language" });
  const keys = (data ?? []).map((r) => r.key as string).sort();
  return {
    countries: keys.filter((k) => k.startsWith("country.")).map((k) => k.slice(8)).map((c) => ({ code: c, label: regions.of(c) ?? c })),
    languages: keys.filter((k) => k.startsWith("language.")).map((k) => k.slice(9)).map((c) => ({ code: c, label: languages.of(c) ?? c })),
  };
}
