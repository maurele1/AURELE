import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ageOn, audienceFor } from "@/lib/auth/age";
import { switchState } from "@/lib/switches/server";

export type AddLearnerCheck =
  | { ok: true; audience: "teen_13_17" }
  | { ok: false; status: number; error: string; message: string };

export const ADD_LEARNER_MESSAGES = {
  unavailable: "AURÈLE is unavailable right now. Please try again in a moment.",
  closed: "Adding a learner of this age is not open yet.",
  adult: "Learners aged 18 and over create their own account.",
  invalidDate: "Please enter a real birth date.",
  tooYoung: "AURÈLE is for learners aged 10 and over.",
  country: "AURÈLE is not open in this country yet.",
} as const;

/**
 * Server checks before a parent adds a learner (docs/05 "Age and audiences",
 * docs/07). Every lookup failure denies. The database re-checks the audience.
 */
export async function checkAddLearner(admin: SupabaseClient, birthDate: string, country: string): Promise<AddLearnerCheck> {
  const deny = (status: number, error: string, message: string): AddLearnerCheck => ({ ok: false, status, error, message });
  const age = ageOn(birthDate);
  const audience = audienceFor(birthDate);
  if (age === null || age < 0) return deny(400, "invalid_birth_date", ADD_LEARNER_MESSAGES.invalidDate);
  if (audience === null) return deny(400, "too_young", ADD_LEARNER_MESSAGES.tooYoung);
  if (audience === "adult") return deny(400, "adult", ADD_LEARNER_MESSAGES.adult);

  const [signup, audienceSwitch, countrySwitch, minAge] = await Promise.all([
    switchState("app.signup"),
    switchState(`audience.${audience}`),
    switchState(`country.${country}`),
    admin.from("platform_settings").select("value").eq("key", "min_age_live").maybeSingle(),
  ]);
  if ([signup, audienceSwitch, countrySwitch].includes("unavailable") || minAge.error || typeof minAge.data?.value !== "number") {
    return deny(503, "unavailable", ADD_LEARNER_MESSAGES.unavailable);
  }
  if (countrySwitch !== "on") return deny(403, "country_closed", ADD_LEARNER_MESSAGES.country);
  // Children stay locked until verified parental consent exists (Milestone 2).
  if (signup !== "on" || audienceSwitch !== "on" || audience !== "teen_13_17" || age < minAge.data.value) {
    return deny(403, "audience_closed", ADD_LEARNER_MESSAGES.closed);
  }
  return { ok: true, audience };
}
