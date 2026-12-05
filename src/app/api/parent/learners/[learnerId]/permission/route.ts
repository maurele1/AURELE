import { NextResponse } from "next/server";
import { z } from "zod";
import { withAccess } from "@/lib/access/server";
import { CONSENT_MESSAGES as M } from "@/lib/consent/messages";
import { jsonError, readJson } from "@/lib/http";
import { logEvent } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PARENT_PERMISSION } from "@/lib/texts/fixed-texts";

// Parent permission (T4), given or withdrawn only by a signed-in parent linked
// to the teen (docs/05). Text typed anywhere else ("I am the parent") changes nothing.

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("give"), version: z.string().max(60) }),
  z.object({ action: z.literal("withdraw") }),
]);
const Id = z.uuid();

const DB_ERRORS: Record<string, [number, string, string]> = {
  not_linked: [403, "not_linked", M.notLinked],
  vpc_required: [403, "vpc_required", M.vpcRequired],
  not_active: [403, "not_allowed", M.notAllowed],
  not_needed: [403, "not_allowed", M.notAllowed],
};

export const POST = withAccess<{ params: Promise<{ learnerId: string }> }>(
  async (req, ctx, access) => {
    const { learnerId } = await ctx.params;
    const body = await readJson(req, Body);
    if (!body || !Id.safeParse(learnerId).success) return jsonError(400, "invalid", M.invalid);
    if (body.action === "give" && body.version !== PARENT_PERMISSION.versionId) return jsonError(409, "outdated", M.outdated);

    const admin = createSupabaseAdminClient();
    const { error } =
      body.action === "give"
        ? await admin.rpc("record_parent_permission", { p_parent_id: access.userId, p_learner_id: learnerId, p_version: body.version })
        : await admin.rpc("withdraw_parent_permission", { p_parent_id: access.userId, p_learner_id: learnerId });
    if (error) {
      logEvent("warn", "parent.permission_failed", { code: error.message });
      const [status, code, message] = DB_ERRORS[error.message] ?? [503, "unavailable", M.unavailable];
      return jsonError(status, code, message);
    }
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  },
  { role: "parent" },
);
