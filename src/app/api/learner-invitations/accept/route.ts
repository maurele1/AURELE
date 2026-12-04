import { NextResponse } from "next/server";
import { z } from "zod";
import { DENY_MESSAGES } from "@/lib/access/messages";
import { hashToken, TOKEN_PATTERN } from "@/lib/access/tokens";
import { readJson, jsonError, BAD_REQUEST_MESSAGE } from "@/lib/http";
import { logEvent } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { switchState } from "@/lib/switches/server";

// Public route, token-gated: a teen invited by their parent sets a password.
// The parent link is created now (docs/05). While private testing is on the
// teen still cannot use AURÈLE: the gate keeps every minor out.

const Body = z.object({ token: z.string().regex(TOKEN_PATTERN), password: z.string().min(12).max(128) });
export const LEARNER_INVITATION_INVALID = "This invitation link is not valid or has expired. Ask your parent for a new one.";
export const ACCOUNT_READY = "Your account is ready. AURÈLE is in private testing, so you can't use it yet.";

export async function POST(req: Request) {
  const body = await readJson(req, Body);
  if (!body) return jsonError(400, "bad_request", BAD_REQUEST_MESSAGE);

  const [privateTesting, signup, teens] = await Promise.all([
    switchState("access.private_testing"),
    switchState("app.signup"),
    switchState("audience.teen_13_17"),
  ]);
  if ([privateTesting, signup, teens].includes("unavailable")) return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);
  if (signup !== "on" || teens !== "on") return jsonError(403, "signup_closed", "New sign-ups are closed right now.");

  const admin = createSupabaseAdminClient();
  const hash = hashToken(body.token);
  const inv = await admin.from("learner_invitations").select("id, email, used_at, expires_at").eq("token_hash", hash).maybeSingle();
  if (inv.error) return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);
  if (!inv.data || inv.data.used_at || new Date(inv.data.expires_at).getTime() <= Date.now()) {
    return jsonError(400, "invitation_invalid", LEARNER_INVITATION_INVALID);
  }

  const created = await admin.auth.admin.createUser({ email: inv.data.email, password: body.password, email_confirm: true });
  if (created.error || !created.data.user) return jsonError(400, "invitation_invalid", LEARNER_INVITATION_INVALID);
  const accepted = await admin.rpc("accept_learner_invitation", { p_token_hash: hash, p_user_id: created.data.user.id });
  if (accepted.error) {
    await admin.auth.admin.deleteUser(created.data.user.id);
    logEvent("warn", "learner_invitation.accept_failed");
    return jsonError(400, "invitation_invalid", LEARNER_INVITATION_INVALID);
  }
  return NextResponse.json({ ok: true, message: ACCOUNT_READY }, { headers: { "Cache-Control": "no-store" } });
}
