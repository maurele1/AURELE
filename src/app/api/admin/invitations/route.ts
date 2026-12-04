import { NextResponse } from "next/server";
import { z } from "zod";
import { withAccess } from "@/lib/access/server";
import { INVITATION_DAYS, newInvitationToken } from "@/lib/access/tokens";
import { getPublicEnv } from "@/lib/env";
import { readJson, jsonError, BAD_REQUEST_MESSAGE } from "@/lib/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ email: z.email().max(254), role: z.enum(["learner", "parent"]).default("learner") });

/** Admin only: creates a single-use invitation and returns its link once. */
export const POST = withAccess(
  async (req, _ctx, access) => {
    const body = await readJson(req, Body);
    if (!body) return jsonError(400, "bad_request", BAD_REQUEST_MESSAGE);

    const { token, hash } = newInvitationToken();
    const expiresAt = new Date(Date.now() + INVITATION_DAYS * 24 * 3600 * 1000);
    const { data, error } = await createSupabaseAdminClient().rpc("create_tester_invitation", {
      p_admin_id: access.userId,
      p_email: body.email,
      p_token_hash: hash,
      p_expires_at: expiresAt.toISOString(),
      p_role: body.role,
    });
    if (error) return jsonError(400, "invitation_not_created", "The invitation could not be created.");

    const origin = getPublicEnv().NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;
    return NextResponse.json(
      { id: data, link: `${origin}/invite/${token}`, expiresAt: expiresAt.toISOString() },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
  { admin: true },
);
