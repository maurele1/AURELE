import { NextResponse } from "next/server";
import { z } from "zod";
import { withAccess } from "@/lib/access/server";
import { readJson, jsonError, BAD_REQUEST_MESSAGE } from "@/lib/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const Body = z.object({ reason: z.string().trim().min(1).max(500) });
const Id = z.uuid();

/** Admin only: revokes a tester's access, with a required reason (audited). */
export const POST = withAccess<{ params: Promise<{ accountId: string }> }>(
  async (req, ctx, access) => {
    const { accountId } = await ctx.params;
    const body = await readJson(req, Body);
    if (!body || !Id.safeParse(accountId).success) return jsonError(400, "bad_request", BAD_REQUEST_MESSAGE);
    const { error } = await createSupabaseAdminClient().rpc("revoke_tester", {
      p_admin_id: access.userId,
      p_account_id: accountId,
      p_reason: body.reason,
    });
    if (error) return jsonError(400, "not_revoked", "This tester could not be revoked.");
    return NextResponse.json({ ok: true });
  },
  { admin: true },
);
