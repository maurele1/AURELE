import { NextResponse } from "next/server";
import { z } from "zod";
import { withAccess } from "@/lib/access/server";
import { audienceFor, ageOn } from "@/lib/auth/age";
import { CONSENT_MESSAGES as M } from "@/lib/consent/messages";
import { jsonError, readJson } from "@/lib/http";
import { logEvent } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { switchState } from "@/lib/switches/server";

// Learner profile (docs/02 step 1.5). An adult tester creates their own
// profile once; afterwards, and for teens (whose birth date and country the
// parent set), only curriculum, level, subjects and language can change here.
// Birth date, audience and country are never taken from this route after creation.

const Body = z.object({
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  country: z.string().regex(/^[A-Z]{2}$/).optional(),
  curriculum: z.string().trim().min(1).max(80),
  level: z.string().trim().min(1).max(40),
  subjects: z.array(z.string().trim().min(1).max(40)).min(1).max(10),
  language: z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/),
});

export const POST = withAccess(
  async (req, _ctx, access) => {
    const body = await readJson(req, Body);
    if (!body) return jsonError(400, "invalid", M.invalid);
    const admin = createSupabaseAdminClient();

    const existing = await admin.from("learner_profiles").select("learner_id").eq("learner_id", access.userId).maybeSingle();
    if (existing.error) return jsonError(503, "unavailable", M.unavailable);
    const creating = !existing.data;

    const checks: Promise<string>[] = [switchState(`language.${body.language}`)];
    if (creating) {
      if (!body.birthDate || !body.country) return jsonError(400, "invalid", M.invalid);
      const age = ageOn(body.birthDate);
      if (age === null || age < 0) return jsonError(400, "invalid_birth_date", M.invalidDate);
      // Private testing is for adults only: nothing is stored for anyone younger.
      if (audienceFor(body.birthDate) !== "adult") {
        logEvent("info", "profile.adult_only_refused");
        return jsonError(403, "adult_only", M.adultOnly);
      }
      checks.push(switchState("app.signup"), switchState("audience.adult"), switchState(`country.${body.country}`));
    }
    const states = await Promise.all(checks);
    if (states.includes("unavailable")) return jsonError(503, "unavailable", M.unavailable);
    if (states[0] !== "on") return jsonError(403, "language_closed", M.language);
    if (creating) {
      if (states[3] !== "on") return jsonError(403, "country_closed", M.country);
      if (states[1] !== "on" || states[2] !== "on") return jsonError(403, "closed", M.closed);
    }

    const { error } = await admin.rpc("save_learner_profile", {
      p_learner_id: access.userId,
      p_birth_date: creating ? body.birthDate : null,
      p_country: creating ? body.country : null,
      p_curriculum: body.curriculum,
      p_level: body.level,
      p_subjects: body.subjects,
      p_language: body.language,
    });
    if (error) {
      logEvent("warn", "profile.save_failed", { code: error.message });
      if (error.message === "adult_only") return jsonError(403, "adult_only", M.adultOnly);
      if (error.message === "invalid_profile") return jsonError(400, "invalid", M.invalid);
      return jsonError(403, "not_allowed", M.notAllowed);
    }
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  },
  { role: "learner" },
);
