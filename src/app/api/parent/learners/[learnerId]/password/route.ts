import { NextResponse } from "next/server";
import { z } from "zod";
import { withAccess } from "@/lib/access/server";
import { readJson, jsonError, BAD_REQUEST_MESSAGE } from "@/lib/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Parent only: set a new password for a parent-managed login. The server
// verifies that this signed-in parent manages and is linked to the learner
// before changing anything (docs/05). There is no self-service reset.

const Body = z.object({ password: z.string().min(12).max(128) });
const Id = z.uuid();
export const NOT_ALLOWED = "You can only reset the password of a learner whose login you manage.";

export const POST = withAccess<{ params: Promise<{ learnerId: string }> }>(
  async (req, ctx, access) => {
    const { learnerId } = await ctx.params;
    const body = await readJson(req, Body);
    if (!body || !Id.safeParse(learnerId).success) return jsonError(400, "bad_request", BAD_REQUEST_MESSAGE);
    const admin = createSupabaseAdminClient();

    const owned = await admin.rpc("parent_managed_login_for", { p_parent_id: access.userId, p_learner_id: learnerId });
    if (owned.error || typeof owned.data !== "string") return jsonError(403, "not_allowed", NOT_ALLOWED);

    const updated = await admin.auth.admin.updateUserById(owned.data, { password: body.password });
    if (updated.error) return jsonError(400, "not_changed", "The password could not be changed.");

    const recorded = await admin.rpc("record_parent_password_reset", { p_parent_id: access.userId, p_learner_id: learnerId });
    if (recorded.error) return jsonError(500, "not_recorded", "The password was changed, but the change could not be recorded.");
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  },
  { role: "parent" },
);
