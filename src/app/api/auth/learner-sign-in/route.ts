import { NextResponse } from "next/server";
import { z } from "zod";
import { DENY_MESSAGES, DENY_STATUS } from "@/lib/access/messages";
import { finishSignIn, landingFor } from "@/lib/auth/finish-sign-in";
import { clearLoginFailures, clientIp, loginAllowed, loginKeys, recordLoginFailure } from "@/lib/auth/rate-limit";
import { normalizeUsername, USERNAME_PATTERN } from "@/lib/auth/username";
import { readJson, jsonError } from "@/lib/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { switchState } from "@/lib/switches/server";

// Public route: sign-in with a parent-managed username (docs/05).
// The username is normalized and mapped to its internal address on the
// server. Every failure (unknown username, wrong password, paused account,
// lockout) returns the same message. The internal address never leaves here.

const Body = z.object({
  username: z.string().max(100),
  password: z.string().max(128),
});

export const GENERIC_FAILURE = "Username or password is incorrect.";

export async function POST(req: Request) {
  const body = await readJson(req, Body);
  if (!body) return jsonError(401, "wrong_credentials", GENERIC_FAILURE);
  const username = normalizeUsername(body.username);

  const privateTesting = await switchState("access.private_testing");
  if (privateTesting === "unavailable") return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);

  const admin = createSupabaseAdminClient();
  const keys = loginKeys(clientIp(req), `username:${username}`);
  const allowed = await loginAllowed(admin, keys);
  if (allowed === "unavailable") return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);
  if (allowed === "blocked") return jsonError(401, "wrong_credentials", GENERIC_FAILURE);

  const fail = async () => {
    await recordLoginFailure(admin, keys);
    return jsonError(401, "wrong_credentials", GENERIC_FAILURE);
  };

  if (!USERNAME_PATTERN.test(username) || body.password.length === 0) return fail();

  const login = await admin.from("learner_logins").select("learner_id, auth_user_id").eq("username_normalized", username).maybeSingle();
  if (login.error) return jsonError(503, "unavailable", DENY_MESSAGES.unavailable);
  if (!login.data) return fail();

  const [user, profile] = await Promise.all([
    admin.auth.admin.getUserById(login.data.auth_user_id),
    admin.from("learner_profiles").select("status").eq("learner_id", login.data.learner_id).maybeSingle(),
  ]);
  if (user.error || !user.data.user?.email || profile.error) return fail();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: user.data.user.email, password: body.password });
  if (error || !data.user) return fail();

  // A paused account gets the same generic message (docs/05).
  if (profile.data?.status && profile.data.status !== "active") {
    await supabase.auth.signOut();
    return fail();
  }
  await clearLoginFailures(admin, keys);

  const decision = await finishSignIn(supabase, admin, data.user.id, privateTesting);
  if (!decision.allow) return jsonError(DENY_STATUS[decision.reason], decision.reason, DENY_MESSAGES[decision.reason]);
  return NextResponse.json({ ok: true, next: landingFor(decision) }, { headers: { "Cache-Control": "no-store" } });
}
