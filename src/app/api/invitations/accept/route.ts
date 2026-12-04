import { NextResponse } from "next/server";
import { z } from "zod";
import { findOpenInvitation } from "@/lib/access/invitations";
import { DENY_MESSAGES } from "@/lib/access/messages";
import { TOKEN_PATTERN } from "@/lib/access/tokens";
import { readJson, jsonError, BAD_REQUEST_MESSAGE } from "@/lib/http";
import { logEvent } from "@/lib/log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { switchState } from "@/lib/switches/server";

// Public route, but only a valid, unused, unexpired invitation gets through.
// The invitation link reached the invitee's email address, so that address is
// treated as verified. Accepting creates an adult tester account.

const Body = z.object({
  token: z.string().regex(TOKEN_PATTERN),
  displayName: z.string().trim().min(1).max(80),
  password: z.string().min(12).max(128),
});

export const INVITATION_INVALID = "This invitation link is not valid or has expired. Ask for a new one.";
export const SIGNUP_CLOSED = "New sign-ups are closed right now.";

export async function POST(req: Request) {
  const body = await readJson(req, Body);
  if (!body) return jsonError(400, "bad_request", BAD_REQUEST_MESSAGE);

  // Settings must load; any failure denies the sign-up.
  const [privateTesting, signup, adults] = await Promise.all([
    switchState("access.private_testing"),
    switchState("app.signup"),
    switchState("audience.adult"),
  ]);
  if ([privateTesting, signup, adults].includes("unavailable")) return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);
  if (signup !== "on" || adults !== "on") return jsonError(403, "signup_closed", SIGNUP_CLOSED);

  const admin = createSupabaseAdminClient();
  const invitation = await findOpenInvitation(admin, body.token);
  if (invitation === "lookup_failed") return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);
  if (!invitation) return jsonError(400, "invitation_invalid", INVITATION_INVALID);

  const created = await admin.auth.admin.createUser({ email: invitation.email, password: body.password, email_confirm: true });
  if (created.error || !created.data.user) {
    logEvent("warn", "invitation.accept_failed", { step: "create_user" });
    return jsonError(400, "invitation_invalid", INVITATION_INVALID);
  }
  const userId = created.data.user.id;

  const accepted = await admin.rpc("accept_tester_invitation", {
    p_token_hash: invitation.hash,
    p_user_id: userId,
    p_display_name: body.displayName,
  });
  if (accepted.error) {
    await admin.auth.admin.deleteUser(userId);
    logEvent("warn", "invitation.accept_failed", { step: "accept" });
    return jsonError(400, "invitation_invalid", INVITATION_INVALID);
  }

  const supabase = await createSupabaseServerClient();
  await supabase.auth.signInWithPassword({ email: invitation.email, password: body.password });
  logEvent("info", "invitation.accepted", { invitation: invitation.id });
  return NextResponse.json({ ok: true, next: "/home" }, { headers: { "Cache-Control": "no-store" } });
}
