import { NextResponse } from "next/server";
import { z } from "zod";
import { withAccess } from "@/lib/access/server";
import { CONSENT_MESSAGES as M } from "@/lib/consent/messages";
import { jsonError, readJson } from "@/lib/http";
import { logEvent } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ADULT_TERMS, TEEN_AGREEMENT } from "@/lib/texts/fixed-texts";

// The learner's own agreement: T3 for adults, T1 for teens (docs/12). The
// version shown must be the current one, and the teen must answer T1's quiz
// correctly. The database checks the audience and, for teens, the parent's permission.

const Body = z.object({
  version: z.string().max(60),
  quizAnswer: z.string().max(200).optional(),
  personalRule: z.string().max(200).optional(),
});

const DB_ERRORS: Record<string, [number, string, string]> = {
  needs_profile: [409, "needs_profile", M.needsProfile],
  needs_parent_permission: [409, "needs_parent_permission", M.needsParentPermission],
  vpc_required: [403, "vpc_required", M.vpcRequired],
  invalid_rule: [400, "invalid", M.invalid],
};

export const POST = withAccess(
  async (req, _ctx, access) => {
    const body = await readJson(req, Body);
    if (!body) return jsonError(400, "invalid", M.invalid);
    const admin = createSupabaseAdminClient();
    const profile = await admin.from("learner_profiles").select("audience").eq("learner_id", access.userId).maybeSingle();
    if (profile.error) return jsonError(503, "unavailable", M.unavailable);
    if (!profile.data) return jsonError(409, "needs_profile", M.needsProfile);

    const audience = profile.data.audience as string;
    let kind: "adult_terms" | "responsibility_agreement";
    if (audience === "adult") {
      if (body.version !== ADULT_TERMS.versionId) return jsonError(409, "outdated", M.outdated);
      kind = "adult_terms";
    } else if (audience === "teen_13_17") {
      if (body.version !== TEEN_AGREEMENT.versionId) return jsonError(409, "outdated", M.outdated);
      if (body.personalRule) return jsonError(400, "invalid", M.invalid);
      if (body.quizAnswer !== TEEN_AGREEMENT.quiz.correct) return jsonError(400, "quiz", M.quiz);
      kind = "responsibility_agreement";
    } else {
      return jsonError(403, "vpc_required", M.vpcRequired);
    }

    const { error } = await admin.rpc("record_learner_agreement", {
      p_learner_id: access.userId,
      p_kind: kind,
      p_version: body.version,
      p_personal_rule: body.personalRule ?? null,
    });
    if (error) {
      logEvent("warn", "agreement.not_recorded", { code: error.message });
      const [status, code, message] = DB_ERRORS[error.message] ?? [403, "not_allowed", M.notAllowed];
      return jsonError(status, code, message);
    }
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  },
  { role: "learner" },
);
